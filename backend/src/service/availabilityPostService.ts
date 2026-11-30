import * as moderationAudit from '../admin/moderationAudit.js';
import { findById, insert, query, transaction, update } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type { AvailabilityPostStatus, ModerationActionType } from '../domain/enums.js';
import type { AvailabilityPostRow } from '../domain/rows.js';
import { mapPage } from '../dto/page.js';
import type { AvailabilityPostBody } from '../dto/requests.js';
import type { Paging } from '../http/params.js';
import { loadPostParts, toAvailabilityPostResponse } from '../mapper/availabilityPostMapper.js';
import { dispatch } from '../notification/notificationDispatcher.js';
import type { NotificationType } from '../notification/notificationType.js';
import { gazetteer } from '../search/ukLocationGazetteer.js';
import { ApiException } from '../support/apiException.js';
import { now, today } from '../support/clock.js';
import { compact } from '../support/collections.js';
import { compareTimes, isBefore } from '../support/time.js';
import * as access from './organisationAccess.js';
import * as referenceData from './referenceDataService.js';

/**
 * Creating, editing, submitting and moderating volunteer availability posts - the reverse
 * of opportunities: here a volunteer advertises when they are free.
 *
 * Every non-approved post is owner-only: a caller who is neither the creator nor entitled
 * to discover it is told the post does not exist rather than that it is forbidden, so
 * guessing an id cannot be used to confirm one exists.
 */

const SUBMITTABLE: AvailabilityPostStatus[] = ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'];

function blankToNull(value: string | null | undefined): string | null {
  return value === null || value === undefined || value.trim() === '' ? null : value.trim();
}

export async function requirePost(postId: string): Promise<AvailabilityPostRow> {
  const post = await findById<AvailabilityPostRow>('availability_post', postId);
  if (!post) {
    throw ApiException.notFound('Availability post');
  }
  return post;
}

function requireOwner(post: AvailabilityPostRow, userId: string): void {
  if (post.creatorUserId !== userId) {
    throw ApiException.forbidden('This is not your availability post');
  }
}

export async function detailOf(post: AvailabilityPostRow) {
  const parts = (await loadPostParts([post])).get(post.id)!;
  return toAvailabilityPostResponse(post, parts);
}

// ------------------------------------------------------------------ create / update

export async function create(userId: string, request: AvailabilityPostBody) {
  return transaction(async () => {
    if (!(await findById('app_user', userId))) {
      throw ApiException.notFound('Account');
    }
    validate(request);
    const details = await resolveDetails(request);
    const post = await insert<AvailabilityPostRow>('availability_post', {
      ...details.columns,
      creatorUserId: userId,
      status: 'DRAFT',
    } as AvailabilityPostRow);
    await saveCollections(post.id, request, details);
    return detailOf(post);
  });
}

export async function updatePost(userId: string, postId: string, request: AvailabilityPostBody) {
  return transaction(async () => {
    let post = await requirePost(postId);
    requireOwner(post, userId);
    if (post.status === 'ARCHIVED') {
      throw ApiException.conflict('availability_post.archived', 'This post is archived. Create a new one instead.');
    }
    validate(request);
    const wasApproved = post.status === 'APPROVED';
    const details = await resolveDetails(request);
    Object.assign(post, details.columns);
    await saveCollections(post.id, request, details);
    if (wasApproved) {
      // The organisations who saw this listing were shown what it said at the time, so
      // any edit to a live post goes back through moderation.
      post.status = 'PENDING_APPROVAL';
      post.submittedAt = now();
    }
    post = await update('availability_post', post);
    return detailOf(post);
  });
}

// ------------------------------------------------------------------ lifecycle

export async function submit(userId: string, postId: string) {
  return transaction(async () => {
    let post = await requirePost(postId);
    requireOwner(post, userId);
    if (!SUBMITTABLE.includes(post.status)) {
      throw ApiException.conflict(
        'availability_post.not_submittable',
        'This post cannot be submitted from its current status',
      );
    }
    post.status = 'PENDING_APPROVAL';
    post.submittedAt = now();
    post = await update('availability_post', post);
    return detailOf(post);
  });
}

export async function archive(userId: string, postId: string) {
  return transaction(async () => {
    let post = await requirePost(postId);
    requireOwner(post, userId);
    post.status = 'ARCHIVED';
    post = await update('availability_post', post);
    return detailOf(post);
  });
}

/** Applies an administrator's moderation decision, in the same shape as for opportunities. */
export async function applyModerationDecision(
  adminUserId: string,
  postId: string,
  action: ModerationActionType,
  reason: string | null,
): Promise<void> {
  await transaction(async () => {
    const post = await requirePost(postId);
    const previous = post.status;
    let next: AvailabilityPostStatus;
    switch (action) {
      case 'APPROVE':
      case 'RESTORE':
        next = 'APPROVED';
        break;
      case 'REJECT':
        next = 'REJECTED';
        break;
      case 'REQUEST_CHANGES':
        next = 'CHANGES_REQUESTED';
        break;
      case 'SUSPEND':
        next = 'SUSPENDED';
        break;
      case 'ARCHIVE':
        next = 'ARCHIVED';
        break;
      default:
        throw ApiException.badRequest(
          'moderation.unsupported_action',
          'A role change is not an availability post moderation decision',
        );
    }
    post.status = next;
    post.moderationReason = reason;
    if (next === 'APPROVED' && post.approvedAt === null) {
      post.approvedAt = now();
    }
    await update('availability_post', post);
    await moderationAudit.record(adminUserId, 'AVAILABILITY_POST', postId, action, previous, next, reason);
    let type: NotificationType | null = null;
    let title = '';
    if (action === 'APPROVE') {
      type = 'AVAILABILITY_POST_APPROVED';
      title = 'Your availability post is live';
    } else if (action === 'REJECT') {
      type = 'AVAILABILITY_POST_REJECTED';
      title = 'Your availability post was not approved';
    } else if (action === 'REQUEST_CHANGES') {
      type = 'AVAILABILITY_POST_CHANGES_REQUESTED';
      title = 'Changes requested on your availability post';
    }
    if (type !== null) {
      await dispatch({
        recipientUserId: post.creatorUserId,
        type,
        title,
        body: reason === null || reason.trim() === '' ? 'Your volunteering availability' : reason,
        linkPath: `/my/availability/${post.id}`,
        entityType: 'AVAILABILITY_POST',
        entityId: post.id,
      });
    }
  });
}

// ------------------------------------------------------------------ scheduled expiry

/** Moves an approved post whose expiry date has passed to EXPIRED. */
export async function expireOverduePosts(): Promise<void> {
  await transaction(async () => {
    const overdue = await query<AvailabilityPostRow>(
      `select * from availability_post where status = 'APPROVED' and expires_at < $1`,
      [today()],
    );
    for (const post of overdue) {
      post.status = 'EXPIRED';
      await update('availability_post', post);
    }
  });
}

// ------------------------------------------------------------------ reads

export async function get(viewerId: string, postId: string) {
  const post = await requirePost(postId);
  if (post.creatorUserId === viewerId) {
    return detailOf(post);
  }
  // Anyone else may only see a post that is actually live, and only if they belong to a
  // verified organisation - otherwise it does not exist as far as they know.
  if (post.status !== 'APPROVED' || isBefore(post.expiresAt, today()) || !(await isVerifiedOrganisationMember(viewerId))) {
    throw ApiException.notFound('Availability post');
  }
  return detailOf(post);
}

export async function listMine(userId: string, paging: Paging) {
  const page = await pagedQuery<AvailabilityPostRow>(
    'select * from availability_post where creator_user_id = $1',
    [userId],
    'created_at desc, id desc',
    paging,
  );
  const parts = await loadPostParts(page.items);
  return mapPage(page, (post) => toAvailabilityPostResponse(post, parts.get(post.id)!));
}

// ------------------------------------------------------------------ internals

function validate(request: AvailabilityPostBody): void {
  if (isBefore(request.availableTo!, request.availableFrom!)) {
    throw ApiException.unprocessable(
      'availability_post.dates',
      'The available-to date cannot be before the available-from date',
    );
  }
  if (
    request.earliestStartTime !== null &&
    request.latestFinishTime !== null &&
    compareTimes(request.latestFinishTime, request.earliestStartTime) <= 0
  ) {
    throw ApiException.unprocessable(
      'availability_post.times',
      'The latest finish time must be after the earliest start time',
    );
  }
  if (request.volunteerCount <= 0) {
    throw ApiException.unprocessable('availability_post.volunteer_count', 'The volunteer count must be at least 1');
  }
  if (request.postType === 'TEAM' && request.volunteerCount <= 1) {
    throw ApiException.unprocessable('availability_post.team_size', 'A team post needs more than one volunteer');
  }
  if (request.travelRadiusKm < 1 || request.travelRadiusKm > 500) {
    throw ApiException.unprocessable(
      'availability_post.travel_radius',
      'The travel radius must be between 1 and 500 kilometres',
    );
  }
  if (isBefore(request.expiresAt!, today())) {
    throw ApiException.unprocessable('availability_post.expires_at', 'The expiry date cannot be in the past');
  }
  if (request.weekdays === null || request.weekdays.length === 0) {
    throw ApiException.unprocessable('availability_post.weekdays', 'Choose at least one day of the week');
  }
  for (const day of request.weekdays) {
    if (day === null || day < 1 || day > 7) {
      throw ApiException.unprocessable('availability_post.weekdays', 'Weekdays must be between 1 (Monday) and 7 (Sunday)');
    }
  }
}

async function resolveDetails(request: AvailabilityPostBody) {
  const activityTypes = await referenceData.resolveActivityTypes(compact(request.activityTypeIds));
  const causeIds = compact(request.causeTypeIds);
  const causeTypes = causeIds.length === 0 ? [] : await referenceData.resolveCauseTypes(causeIds);
  const columns: Partial<AvailabilityPostRow> = {
    postType: request.postType!,
    companyName: blankToNull(request.companyName),
    teamName: blankToNull(request.teamName),
    volunteerCount: request.volunteerCount,
    locationLabel: request.locationLabel!.trim(),
    postcodeArea: blankToNull(request.postcodeArea),
    ...resolveCoordinates(request),
    travelRadiusKm: request.travelRadiusKm,
    availableFrom: request.availableFrom!,
    availableTo: request.availableTo!,
    earliestStartTime: request.earliestStartTime,
    latestFinishTime: request.latestFinishTime,
    transportNotes: blankToNull(request.transportNotes),
    budgetPreference: request.budgetPreference!,
    environmentPreference: request.environmentPreference!,
    physicalPreference: request.physicalPreference!,
    introduction: blankToNull(request.introduction),
    contactPreference: request.contactPreference!,
    expiresAt: request.expiresAt!,
  };
  return {
    columns,
    activityTypeIds: activityTypes.map((type) => type.id),
    causeTypeIds: causeTypes.map((type) => type.id),
  };
}

/**
 * Explicit coordinates when given; otherwise an approximation from the typed location or
 * postcode area via the bundled gazetteer. Left null when neither matches, so the post is
 * still valid but simply will not surface in a distance-based search.
 */
function resolveCoordinates(request: AvailabilityPostBody): { latitude: number | null; longitude: number | null } {
  if (request.latitude !== null && request.longitude !== null) {
    return { latitude: request.latitude, longitude: request.longitude };
  }
  let resolved = gazetteer().resolve(request.locationLabel);
  if (!resolved && request.postcodeArea !== null && request.postcodeArea.trim() !== '') {
    resolved = gazetteer().resolve(request.postcodeArea);
  }
  return resolved ? { latitude: resolved.latitude, longitude: resolved.longitude } : { latitude: null, longitude: null };
}

async function saveCollections(
  postId: string,
  request: AvailabilityPostBody,
  details: { activityTypeIds: string[]; causeTypeIds: string[] },
): Promise<void> {
  await referenceData.replaceLinks(
    'availability_post_activity_type',
    'availability_post_id',
    'activity_type_id',
    postId,
    details.activityTypeIds,
  );
  await referenceData.replaceLinks(
    'availability_post_cause_type',
    'availability_post_id',
    'cause_type_id',
    postId,
    details.causeTypeIds,
  );
  await query('delete from availability_post_weekday where availability_post_id = $1', [postId]);
  for (const day of new Set(compact(request.weekdays))) {
    await query('insert into availability_post_weekday (availability_post_id, weekday) values ($1, $2)', [postId, day]);
  }
  await query('delete from availability_post_skill where availability_post_id = $1', [postId]);
  if (request.skills === null) {
    return;
  }
  // The unique constraint is on (post, skill), so duplicates are dropped here rather than
  // allowed to fail the insert.
  const seen = new Set<string>();
  for (const raw of request.skills) {
    if (raw === null) {
      continue;
    }
    const skill = raw.trim();
    if (skill === '' || seen.has(skill.toLowerCase())) {
      continue;
    }
    seen.add(skill.toLowerCase());
    await insert('availability_post_skill', { availabilityPostId: postId, skill });
  }
}

/** True when the user is an active member of at least one verified organisation. */
async function isVerifiedOrganisationMember(userId: string): Promise<boolean> {
  for (const organisationId of await access.organisationIdsFor(userId)) {
    const organisation = await findById<{ status: string }>('organisation', organisationId);
    if (organisation?.status === 'VERIFIED') {
      return true;
    }
  }
  return false;
}
