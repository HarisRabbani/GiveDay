import { findById, query, queryOne, scalar, transaction, update } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type {
  AvailabilityPostStatus,
  MediaModerationStatus,
  ModerationActionType,
  ModerationStatus,
  ReportStatus,
  ReviewStatus,
} from '../domain/enums.js';
import type {
  AvailabilityPostRow,
  ContentReportRow,
  MediaAssetRow,
  OpportunityRow,
  OrganisationRow,
  ReviewRow,
} from '../domain/rows.js';
import { mapPage } from '../dto/page.js';
import type { Paging } from '../http/params.js';
import { dispatch } from '../notification/notificationDispatcher.js';
import type { NotificationType } from '../notification/notificationType.js';
import { applyModerationDecision } from '../service/opportunityService.js';
import { REVIEW_VIEW, type ReviewView } from '../service/reviewService.js';
import { ApiException } from '../support/apiException.js';
import { now } from '../support/clock.js';
import * as moderationAudit from './moderationAudit.js';
import { requireReason } from './moderationReasonPolicy.js';

/**
 * The admin queues for opportunities, availability posts, media, reviews and reports, and
 * the decisions taken on them. Every decision is recorded on the moderation audit trail in
 * the same transaction as the state change.
 */

function unsupported(message: string): ApiException {
  return ApiException.badRequest('moderation.unsupported_action', message);
}

// ------------------------------------------------------------------ opportunities

async function toAdminOpportunity(opportunity: OpportunityRow) {
  const organisation = (await findById<OrganisationRow>('organisation', opportunity.organisationId))!;
  const activityLabels = await query<{ label: string }>(
    `select t.label from opportunity_activity_type l join activity_type t on t.id = l.activity_type_id
      where l.opportunity_id = $1 order by t.label`,
    [opportunity.id],
  );
  const causeLabels = await query<{ label: string }>(
    `select t.label from opportunity_cause_type l join cause_type t on t.id = l.cause_type_id
      where l.opportunity_id = $1 order by t.label`,
    [opportunity.id],
  );
  return {
    id: opportunity.id,
    title: opportunity.title,
    summary: opportunity.summary,
    organisation: { id: organisation.id, name: organisation.name, status: organisation.status },
    venueName: opportunity.venueName,
    city: opportunity.city,
    postcode: opportunity.postcode,
    latitude: opportunity.latitude,
    longitude: opportunity.longitude,
    remote: opportunity.remote,
    costType: opportunity.costType,
    costAmount: opportunity.costAmount,
    costDescription: opportunity.costDescription,
    minGroupSize: opportunity.minGroupSize,
    maxGroupSize: opportunity.maxGroupSize,
    activityTypes: activityLabels.map((row) => row.label),
    causeTypes: causeLabels.map((row) => row.label),
    slotCount: await scalar('select count(*) from opportunity_slot where opportunity_id = $1', [opportunity.id]),
    moderationStatus: opportunity.moderationStatus,
    moderationReason: opportunity.moderationReason,
    submittedAt: opportunity.submittedAt,
    publishedAt: opportunity.publishedAt,
    archivedAt: opportunity.archivedAt,
    createdAt: opportunity.createdAt,
  };
}

async function requireOpportunity(opportunityId: string): Promise<OpportunityRow> {
  const opportunity = await findById<OpportunityRow>('opportunity', opportunityId);
  if (!opportunity) {
    throw ApiException.notFound('Opportunity');
  }
  return opportunity;
}

/** The opportunity queue, oldest submission first, defaulting to those awaiting approval. */
export async function searchOpportunities(status: ModerationStatus | null, text: string | null, paging: Paging) {
  const trimmed = text === null || text.trim() === '' ? null : text.trim();
  const page = await pagedQuery<OpportunityRow>(
    `select o.* from opportunity o join organisation org on org.id = o.organisation_id
      where o.moderation_status = $1
        and ($2::text is null or lower(o.title) like '%' || lower($2::text) || '%'
             or lower(org.name) like '%' || lower($2::text) || '%')`,
    [status ?? 'PENDING_APPROVAL', trimmed],
    'o.submitted_at asc nulls last, o.id asc',
    paging,
  );
  return mapPage(page, toAdminOpportunity);
}

export async function getOpportunity(opportunityId: string) {
  return toAdminOpportunity(await requireOpportunity(opportunityId));
}

export async function decideOpportunity(
  adminUserId: string,
  opportunityId: string,
  action: ModerationActionType,
  reason: string | null,
) {
  return transaction(async () => {
    requireReason(action, reason);
    await applyModerationDecision(adminUserId, opportunityId, action, reason);
    return toAdminOpportunity(await requireOpportunity(opportunityId));
  });
}

// ------------------------------------------------------------------ availability posts

async function toAdminAvailabilityPost(post: AvailabilityPostRow) {
  const creator = await queryOne<{ displayName: string }>('select display_name from app_user where id = $1', [
    post.creatorUserId,
  ]);
  return {
    id: post.id,
    postType: post.postType,
    volunteerCount: post.volunteerCount,
    locationLabel: post.locationLabel,
    postcodeArea: post.postcodeArea,
    latitude: post.latitude,
    longitude: post.longitude,
    travelRadiusKm: post.travelRadiusKm,
    availableFrom: post.availableFrom,
    availableTo: post.availableTo,
    earliestStartTime: post.earliestStartTime,
    latestFinishTime: post.latestFinishTime,
    budgetPreference: post.budgetPreference,
    environmentPreference: post.environmentPreference,
    physicalPreference: post.physicalPreference,
    introduction: post.introduction,
    contactPreference: post.contactPreference,
    expiresAt: post.expiresAt,
    status: post.status,
    moderationReason: post.moderationReason,
    submittedAt: post.submittedAt,
    approvedAt: post.approvedAt,
    creatorDisplayName: creator!.displayName,
    createdAt: post.createdAt,
  };
}

async function requireAvailabilityPost(postId: string): Promise<AvailabilityPostRow> {
  const post = await findById<AvailabilityPostRow>('availability_post', postId);
  if (!post) {
    throw ApiException.notFound('Availability post');
  }
  return post;
}

/** The availability post queue: a work queue, so oldest first. */
export async function searchAvailabilityPosts(status: AvailabilityPostStatus | null, paging: Paging) {
  const page = await pagedQuery<AvailabilityPostRow>(
    'select * from availability_post where status = $1',
    [status ?? 'PENDING_APPROVAL'],
    'submitted_at asc nulls last, id asc',
    paging,
  );
  return mapPage(page, toAdminAvailabilityPost);
}

export async function getAvailabilityPost(postId: string) {
  return toAdminAvailabilityPost(await requireAvailabilityPost(postId));
}

const POST_TRANSITIONS: Partial<Record<ModerationActionType, { next: AvailabilityPostStatus; type: NotificationType; title: string }>> = {
  APPROVE: { next: 'APPROVED', type: 'AVAILABILITY_POST_APPROVED', title: 'Your availability post is live' },
  REJECT: { next: 'REJECTED', type: 'AVAILABILITY_POST_REJECTED', title: 'Your availability post was not approved' },
  REQUEST_CHANGES: {
    next: 'CHANGES_REQUESTED',
    type: 'AVAILABILITY_POST_CHANGES_REQUESTED',
    title: 'Changes requested on your availability post',
  },
  SUSPEND: { next: 'SUSPENDED', type: 'AVAILABILITY_POST_SUSPENDED', title: 'Your availability post has been suspended' },
};

export async function decideAvailabilityPost(
  adminUserId: string,
  postId: string,
  action: ModerationActionType,
  reason: string | null,
) {
  return transaction(async () => {
    requireReason(action, reason);
    let post = await requireAvailabilityPost(postId);
    const previous = post.status;
    const transition = POST_TRANSITIONS[action];
    if (!transition) {
      throw unsupported('This action is not available for availability posts');
    }
    // A review decision only makes sense on a post its author actually submitted:
    // approving a DRAFT would publish someone's unfinished post - including where and when
    // they are available - without them asking. Suspend stays unconstrained.
    const review = action === 'APPROVE' || action === 'REJECT' || action === 'REQUEST_CHANGES';
    if (review && previous !== 'PENDING_APPROVAL') {
      throw ApiException.conflict(
        'availability_post.not_pending_approval',
        'Only an availability post submitted for approval can be approved, rejected or sent back for changes',
      );
    }
    post.status = transition.next;
    post.moderationReason = reason;
    if (transition.next === 'APPROVED' && post.approvedAt === null) {
      post.approvedAt = now();
    }
    post = await update('availability_post', post);
    await moderationAudit.record(adminUserId, 'AVAILABILITY_POST', postId, action, previous, transition.next, reason);
    await dispatch({
      recipientUserId: post.creatorUserId,
      type: transition.type,
      title: transition.title,
      body: reason === null || reason.trim() === '' ? post.locationLabel : `${post.locationLabel} - ${reason}`,
      linkPath: `/availability-posts/${post.id}`,
      entityType: 'AVAILABILITY_POST',
      entityId: post.id,
    });
    return toAdminAvailabilityPost(post);
  });
}

// ------------------------------------------------------------------ media

type MediaWithUploader = MediaAssetRow & { uploaderDisplayName: string | null };

function toAdminMedia(media: MediaWithUploader) {
  return {
    id: media.id,
    thumbnailUrl: `/api/media/${media.id}/thumbnail`,
    uploaderDisplayName: media.uploaderDisplayName,
    originalFilename: media.originalFilename,
    contentType: media.contentType,
    width: media.width,
    height: media.height,
    sizeBytes: media.sizeBytes,
    moderationStatus: media.moderationStatus,
    moderationReason: media.moderationReason,
    createdAt: media.createdAt,
  };
}

const MEDIA_VIEW = `select m.*, u.display_name as uploader_display_name from media_asset m
   left join app_user u on u.id = m.uploaded_by`;

/** The media queue: a work queue, so oldest first. */
export async function searchMedia(status: MediaModerationStatus | null, paging: Paging) {
  const page = await pagedQuery<MediaWithUploader>(
    `${MEDIA_VIEW} where m.moderation_status = $1`,
    [status ?? 'PENDING_APPROVAL'],
    'm.created_at asc, m.id asc',
    paging,
  );
  return mapPage(page, toAdminMedia);
}

export async function decideMedia(adminUserId: string, mediaId: string, action: ModerationActionType, reason: string | null) {
  return transaction(async () => {
    requireReason(action, reason);
    const media = await findById<MediaAssetRow>('media_asset', mediaId);
    if (!media) {
      throw ApiException.notFound('Media');
    }
    const previous = media.moderationStatus;
    let next: MediaModerationStatus;
    if (action === 'APPROVE') {
      next = 'APPROVED';
    } else if (action === 'REJECT') {
      next = 'REJECTED';
    } else {
      throw unsupported('Media can only be approved or rejected');
    }
    media.moderationStatus = next;
    media.moderationReason = reason;
    await update('media_asset', media);
    await moderationAudit.record(adminUserId, 'MEDIA_ASSET', mediaId, action, previous, next, reason);
    if (media.uploadedBy !== null) {
      await dispatch({
        recipientUserId: media.uploadedBy,
        type: action === 'APPROVE' ? 'MEDIA_APPROVED' : 'MEDIA_REJECTED',
        title: action === 'APPROVE' ? 'Your uploaded image was approved' : 'Your uploaded image was rejected',
        body: reason === null || reason.trim() === '' ? media.originalFilename : reason,
        linkPath: null,
        entityType: 'MEDIA_ASSET',
        entityId: media.id,
      });
    }
    return toAdminMedia((await queryOne<MediaWithUploader>(`${MEDIA_VIEW} where m.id = $1`, [mediaId]))!);
  });
}

// ------------------------------------------------------------------ reviews

async function toAdminReview(review: ReviewView) {
  const reported = (await scalar(
    `select count(*) from content_report where entity_type = 'REVIEW' and entity_id = $1`,
    [review.id],
  )) > 0;
  return {
    id: review.id,
    bookingId: review.bookingId,
    direction: review.direction,
    authorDisplayName: review.authorDisplayName,
    organisationName: review.organisationName,
    opportunityTitle: review.opportunityTitle,
    subjectDisplayName: review.subjectDisplayName,
    overallRating: review.overallRating,
    communicationRating: review.communicationRating,
    organisationRating: review.organisationRating,
    accuracyRating: review.accuracyRating,
    reliabilityRating: review.reliabilityRating,
    preparednessRating: review.preparednessRating,
    comment: review.comment,
    status: review.status,
    moderationReason: review.moderationReason,
    reported,
    createdAt: review.createdAt,
  };
}

/** The review queue, optionally by status and to reported reviews only, newest first. */
export async function searchReviews(status: ReviewStatus | null, reportedOnly: boolean, paging: Paging) {
  const page = await pagedQuery<ReviewView>(
    `${REVIEW_VIEW} where ($1::text is null or r.status = $1::text)
        and ($2::boolean = false or exists (
              select 1 from content_report cr where cr.entity_type = 'REVIEW' and cr.entity_id = r.id))`,
    [status, reportedOnly],
    'r.created_at desc, r.id desc',
    paging,
  );
  return mapPage(page, toAdminReview);
}

/**
 * Suspends, restores or removes a review. `review.status` has no archive state, so "remove"
 * is recorded as an ARCHIVE action - taking the review permanently out of circulation.
 */
export async function decideReview(
  adminUserId: string,
  reviewId: string,
  action: 'SUSPEND' | 'RESTORE' | 'ARCHIVE',
  next: ReviewStatus,
  reason: string | null,
) {
  return transaction(async () => {
    requireReason(action, reason);
    const review = await findById<ReviewRow>('review', reviewId);
    if (!review) {
      throw ApiException.notFound('Review');
    }
    const previous = review.status;
    review.status = next;
    review.moderationReason = reason;
    await update('review', review);
    await moderationAudit.record(adminUserId, 'REVIEW', reviewId, action, previous, next, reason);
    return toAdminReview((await queryOne<ReviewView>(`${REVIEW_VIEW} where r.id = $1`, [reviewId]))!);
  });
}

// ------------------------------------------------------------------ reports

const OPEN_REPORT_STATUSES: ReportStatus[] = ['OPEN', 'INVESTIGATING'];

type ReportView = ContentReportRow & {
  reasonLabel: string;
  reporterDisplayName: string;
  handledByDisplayName: string | null;
};

const REPORT_VIEW = `select c.*, rr.label as reason_label, rep.display_name as reporter_display_name,
        h.display_name as handled_by_display_name
   from content_report c join report_reason rr on rr.code = c.reason_code
   join app_user rep on rep.id = c.reporter_user_id left join app_user h on h.id = c.handled_by_user_id`;

function truncate(text: string | null): string {
  if (text === null) {
    return '';
  }
  return text.length > 140 ? text.slice(0, 140) + '...' : text;
}

/** A short, human-readable description of whatever was reported. */
async function summarise(report: ContentReportRow): Promise<string> {
  const id = report.entityId;
  switch (report.entityType) {
    case 'ORGANISATION': {
      const row = await queryOne<{ name: string }>('select name from organisation where id = $1', [id]);
      return row?.name ?? 'Organisation (no longer exists)';
    }
    case 'OPPORTUNITY': {
      const row = await queryOne<{ title: string }>('select title from opportunity where id = $1', [id]);
      return row?.title ?? 'Opportunity (no longer exists)';
    }
    case 'AVAILABILITY_POST': {
      const row = await queryOne<{ locationLabel: string; displayName: string }>(
        `select p.location_label, u.display_name from availability_post p join app_user u on u.id = p.creator_user_id
          where p.id = $1`,
        [id],
      );
      return row ? `${row.locationLabel} (by ${row.displayName})` : 'Availability post (no longer exists)';
    }
    case 'REVIEW': {
      const row = await queryOne<{ comment: string | null; displayName: string }>(
        `select r.comment, u.display_name from review r join app_user u on u.id = r.author_user_id where r.id = $1`,
        [id],
      );
      if (!row) {
        return 'Review (no longer exists)';
      }
      return row.comment === null || row.comment.trim() === ''
        ? `Review by ${row.displayName}`
        : `Review by ${row.displayName}: ${truncate(row.comment)}`;
    }
    case 'MESSAGE': {
      const row = await queryOne<{ body: string }>('select body from message where id = $1', [id]);
      return row ? truncate(row.body) : 'Message (no longer exists)';
    }
    case 'USER': {
      const row = await queryOne<{ displayName: string }>('select display_name from app_user where id = $1', [id]);
      return row?.displayName ?? 'User (no longer exists)';
    }
  }
}

async function toAdminReport(report: ReportView) {
  return {
    id: report.id,
    entityType: report.entityType,
    entityId: report.entityId,
    reportedEntitySummary: await summarise(report),
    reasonCode: report.reasonCode,
    reasonLabel: report.reasonLabel,
    details: report.details,
    reporterDisplayName: report.reporterDisplayName,
    status: report.status,
    adminNotes: report.adminNotes,
    handledByDisplayName: report.handledByDisplayName,
    handledAt: report.handledAt,
    createdAt: report.createdAt,
  };
}

async function requireReport(reportId: string): Promise<ReportView> {
  const report = await queryOne<ReportView>(`${REPORT_VIEW} where c.id = $1`, [reportId]);
  if (!report) {
    throw ApiException.notFound('Report');
  }
  return report;
}

/** The report queue, newest first, defaulting to open and investigating reports. */
export async function searchReports(status: ReportStatus | null, paging: Paging) {
  const page = await pagedQuery<ReportView>(
    `${REPORT_VIEW} where c.status = any($1::text[])`,
    [status === null ? OPEN_REPORT_STATUSES : [status]],
    'c.created_at desc, c.id desc',
    paging,
  );
  return mapPage(page, toAdminReport);
}

export async function getReport(reportId: string) {
  return toAdminReport(await requireReport(reportId));
}

/**
 * Bookkeeping on the report itself, not a decision on the reported content (the admin acts
 * on that through its own queue), so it updates the report directly.
 */
export async function updateReportStatus(adminUserId: string, reportId: string, status: ReportStatus, adminNotes: string | null) {
  return transaction(async () => {
    const report = await findById<ContentReportRow>('content_report', reportId);
    if (!report) {
      throw ApiException.notFound('Report');
    }
    if (!(await findById('app_user', adminUserId))) {
      throw ApiException.notFound('Administrator');
    }
    report.status = status;
    if (adminNotes !== null) {
      report.adminNotes = adminNotes;
    }
    report.handledByUserId = adminUserId;
    report.handledAt = now();
    await update('content_report', report);
    return toAdminReport(await requireReport(reportId));
  });
}
