import * as moderationAudit from '../admin/moderationAudit.js';
import { exists, findById, insert, query, transaction, update } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type { ModerationActionType, ModerationStatus } from '../domain/enums.js';
import type { OpportunityRow, OpportunitySkillRow, OrganisationRow } from '../domain/rows.js';
import { mapPage } from '../dto/page.js';
import type { OpportunityDetails } from '../dto/requests.js';
import type { Paging } from '../http/params.js';
import {
  toOpportunityDetail,
  toSlotResponse,
  type OpportunityDetailResponse,
  type OpportunitySlotResponse,
} from '../mapper/opportunityMapper.js';
import { dispatch } from '../notification/notificationDispatcher.js';
import type { NotificationType } from '../notification/notificationType.js';
import { bookedCapacityBySlotIds, findUpcomingOpen } from '../repository/slotRepository.js';
import { findPrincipal, isPlatformAdmin } from '../security/currentUser.js';
import { ApiException } from '../support/apiException.js';
import { compact } from '../support/collections.js';
import { now, today } from '../support/clock.js';
import * as access from './organisationAccess.js';
import * as referenceData from './referenceDataService.js';
import type { OpportunitySlotRow } from '../domain/rows.js';
import type { OpportunityImageWithStatus } from './mediaService.js';

/**
 * Creating, editing, submitting and moderating opportunities. Two rules carry most of the
 * product weight:
 *
 *  - Only a VERIFIED organisation can publish. An unverified or suspended organisation can
 *    draft, but not submit.
 *  - A MATERIAL edit to an already-approved opportunity sends it back for moderation,
 *    because the listing volunteers relied on has changed. Routine upkeep (parking notes,
 *    refreshments, slot management, reconfirmation) does not.
 */

/** How many upcoming slots the detail response carries inline. */
const DETAIL_SLOT_LIMIT = 20;

export interface OpportunitySaveResponse {
  opportunity: OpportunityDetailResponse;
  returnedToPendingApproval: boolean;
}

export async function requireOpportunity(opportunityId: string): Promise<OpportunityRow> {
  const opportunity = await findById<OpportunityRow>('opportunity', opportunityId);
  if (!opportunity) {
    throw ApiException.notFound('Opportunity');
  }
  return opportunity;
}

async function organisationOf(opportunity: OpportunityRow): Promise<OrganisationRow> {
  return (await findById<OrganisationRow>('organisation', opportunity.organisationId))!;
}

// ------------------------------------------------------------------ create / update

export async function create(userId: string, organisationId: string, request: OpportunityDetails) {
  return transaction(async (): Promise<OpportunitySaveResponse> => {
    await access.requireMember(userId, organisationId);
    const organisation = await findById<OrganisationRow>('organisation', organisationId);
    if (!organisation) {
      throw ApiException.notFound('Organisation');
    }
    if (organisation.status === 'SUSPENDED') {
      throw ApiException.conflict(
        'organisation.suspended',
        'This organisation is suspended and cannot create opportunities',
      );
    }
    validate(request);
    const details = await resolveDetails(request);
    let opportunity = await insert<OpportunityRow>('opportunity', {
      ...details.columns,
      organisationId,
      moderationStatus: 'DRAFT',
    } as OpportunityRow);
    await saveLinks(opportunity.id, details.activityTypeIds, details.causeTypeIds);
    await replaceSkills(opportunity.id, compact(request.skills));
    opportunity.searchText = await buildSearchText(opportunity, organisation, request);
    opportunity = await update('opportunity', opportunity);
    return { opportunity: await detailOf(opportunity, true), returnedToPendingApproval: false };
  });
}

export async function updateOpportunity(userId: string, opportunityId: string, request: OpportunityDetails) {
  return transaction(async (): Promise<OpportunitySaveResponse> => {
    let opportunity = await requireOpportunity(opportunityId);
    await access.requireMember(userId, opportunity.organisationId);
    if (opportunity.moderationStatus === 'ARCHIVED') {
      throw ApiException.conflict('opportunity.archived', 'This opportunity is archived. Restore it before editing.');
    }
    validate(request);
    const wasApproved =
      opportunity.moderationStatus === 'APPROVED' || opportunity.moderationStatus === 'NEEDS_RECONFIRMATION';
    const material = wasApproved && isMaterialChange(opportunity, request);
    const details = await resolveDetails(request);
    Object.assign(opportunity, details.columns);
    await saveLinks(opportunity.id, details.activityTypeIds, details.causeTypeIds);
    await replaceSkills(opportunity.id, compact(request.skills));
    opportunity.searchText = await buildSearchText(opportunity, await organisationOf(opportunity), request);
    if (material) {
      // The listing volunteers were shown has changed in a way that affects their
      // decision, so it leaves public search until an administrator re-approves it.
      opportunity.moderationStatus = 'PENDING_APPROVAL';
      opportunity.submittedAt = now();
    }
    opportunity = await update('opportunity', opportunity);
    return { opportunity: await detailOf(opportunity, true), returnedToPendingApproval: material };
  });
}

// ------------------------------------------------------------------ lifecycle

export async function submit(userId: string, opportunityId: string) {
  return transaction(async () => {
    let opportunity = await requireOpportunity(opportunityId);
    await access.requireMember(userId, opportunity.organisationId);
    const organisation = await organisationOf(opportunity);
    if (organisation.status !== 'VERIFIED') {
      throw ApiException.conflict(
        'organisation.not_verified',
        'Your organisation must be verified before you can publish opportunities',
      );
    }
    const status = opportunity.moderationStatus;
    if (status !== 'DRAFT' && status !== 'CHANGES_REQUESTED' && status !== 'REJECTED') {
      throw ApiException.conflict(
        'opportunity.not_submittable',
        'This opportunity cannot be submitted from its current status',
      );
    }
    if ((await findUpcomingOpen(opportunityId, today())).length === 0) {
      throw ApiException.unprocessable(
        'opportunity.no_slots',
        'Add at least one future date before submitting for approval',
      );
    }
    opportunity.moderationStatus = 'PENDING_APPROVAL';
    opportunity.submittedAt = now();
    opportunity = await update('opportunity', opportunity);
    return detailOf(opportunity, true);
  });
}

/** Resets the freshness clock, and revives an opportunity that had gone stale. */
export async function confirmAvailability(userId: string, opportunityId: string) {
  return transaction(async () => {
    let opportunity = await requireOpportunity(opportunityId);
    await access.requireMember(userId, opportunity.organisationId);
    opportunity.lastAvailabilityConfirmedAt = now();
    if (opportunity.moderationStatus === 'NEEDS_RECONFIRMATION') {
      opportunity.moderationStatus = 'APPROVED';
    }
    opportunity = await update('opportunity', opportunity);
    return detailOf(opportunity, true);
  });
}

export async function archive(userId: string, opportunityId: string) {
  return transaction(async () => {
    let opportunity = await requireOpportunity(opportunityId);
    await access.requireAdmin(userId, opportunity.organisationId);
    opportunity.moderationStatus = 'ARCHIVED';
    opportunity.archivedAt = now();
    opportunity = await update('opportunity', opportunity);
    return detailOf(opportunity, true);
  });
}

export async function restore(userId: string, opportunityId: string) {
  return transaction(async () => {
    let opportunity = await requireOpportunity(opportunityId);
    await access.requireAdmin(userId, opportunity.organisationId);
    if (opportunity.moderationStatus !== 'ARCHIVED') {
      throw ApiException.conflict('opportunity.not_archived', 'Only an archived opportunity can be restored');
    }
    // Restoring returns it to draft; publishing again requires approval.
    opportunity.moderationStatus = 'DRAFT';
    opportunity.archivedAt = null;
    opportunity = await update('opportunity', opportunity);
    return detailOf(opportunity, true);
  });
}

/**
 * Applies an administrator's moderation decision. The admin area owns the queues; the
 * transition itself lives here with the rest of the opportunity rules.
 */
export async function applyModerationDecision(
  adminUserId: string,
  opportunityId: string,
  action: ModerationActionType,
  reason: string | null,
): Promise<void> {
  await transaction(async () => {
    const opportunity = await requireOpportunity(opportunityId);
    const previous = opportunity.moderationStatus;
    const next = nextStatus(action);
    requireModeratable(action, previous);
    opportunity.moderationStatus = next;
    opportunity.moderationReason = reason;
    if (next === 'APPROVED') {
      if (opportunity.publishedAt === null) {
        opportunity.publishedAt = now();
      }
      // Approval is also a statement that the availability is current.
      opportunity.lastAvailabilityConfirmedAt = now();
    }
    if (next === 'ARCHIVED') {
      opportunity.archivedAt = now();
    }
    await update('opportunity', opportunity);
    await moderationAudit.record(adminUserId, 'OPPORTUNITY', opportunityId, action, previous, next, reason);
    await notifyOrganisationMembers(opportunity, action, reason);
  });
}

function unsupported(): ApiException {
  return ApiException.badRequest(
    'moderation.unsupported_action',
    'A role change is not an opportunity moderation decision',
  );
}

function nextStatus(action: ModerationActionType): ModerationStatus {
  switch (action) {
    case 'APPROVE':
      return 'APPROVED';
    case 'REJECT':
      return 'REJECTED';
    case 'REQUEST_CHANGES':
      return 'CHANGES_REQUESTED';
    case 'SUSPEND':
      return 'SUSPENDED';
    case 'ARCHIVE':
      return 'ARCHIVED';
    case 'RESTORE':
      return 'APPROVED';
    default:
      throw unsupported();
  }
}

/**
 * A review decision only makes sense on something actually submitted for review. Without
 * this, approving a DRAFT publishes an organisation's unfinished listing without them ever
 * asking for it. Suspend, archive and restore are corrective actions on live listings and
 * deliberately not constrained.
 */
function requireModeratable(action: ModerationActionType, current: ModerationStatus): void {
  const review = action === 'APPROVE' || action === 'REJECT' || action === 'REQUEST_CHANGES';
  if (!review) {
    return;
  }
  // NEEDS_RECONFIRMATION is included: a stale listing is waiting on the same decision.
  if (current !== 'PENDING_APPROVAL' && current !== 'NEEDS_RECONFIRMATION') {
    throw ApiException.conflict(
      'opportunity.not_pending_review',
      'Only an opportunity submitted for review can be approved, rejected or sent back for changes',
    );
  }
}

// ------------------------------------------------------------------ reads

export async function get(opportunityId: string) {
  const opportunity = await requireOpportunity(opportunityId);
  const organisation = await organisationOf(opportunity);
  const privileged = await isPrivileged(opportunity);
  if (!privileged && !(opportunity.moderationStatus === 'APPROVED' && organisation.status === 'VERIFIED')) {
    // Not "awaiting approval" - an outsider is simply told it does not exist.
    throw ApiException.notFound('Opportunity');
  }
  return detailOf(opportunity, privileged);
}

export async function listForOrganisation(
  userId: string,
  organisationId: string,
  status: ModerationStatus | null,
  paging: Paging,
) {
  await access.requireMember(userId, organisationId);
  const page = await pagedQuery<OpportunityRow>(
    `select * from opportunity where organisation_id = $1 and ($2::text is null or moderation_status = $2::text)`,
    [organisationId, status],
    'updated_at desc, id desc',
    paging,
  );
  return mapPage(page, (opportunity) => detailOf(opportunity, true));
}

// ------------------------------------------------------------------ internals

function validate(request: OpportunityDetails): void {
  if (request.maxGroupSize < request.minGroupSize) {
    throw ApiException.unprocessable(
      'opportunity.group_size',
      'The maximum group size cannot be smaller than the minimum',
    );
  }
  const paid = request.costType === 'PER_PERSON' || request.costType === 'PER_GROUP';
  if (paid && (request.costAmount === null || request.costAmount <= 0)) {
    throw ApiException.unprocessable('opportunity.cost_amount', 'Give the amount for a per-person or per-group cost');
  }
  if (request.costType === 'FREE' && request.costAmount !== null && request.costAmount > 0) {
    throw ApiException.unprocessable('opportunity.cost_amount', 'A free opportunity cannot have a cost amount');
  }
  if ((request.environment === 'REMOTE') !== request.remote) {
    throw ApiException.unprocessable(
      'opportunity.remote_mismatch',
      'A remote opportunity must have its environment set to remote, and vice versa',
    );
  }
  if (!request.remote && (request.latitude === null || request.longitude === null)) {
    throw ApiException.unprocessable(
      'opportunity.location_required',
      'Give a location for an opportunity that happens in person',
    );
  }
}

/** The request's column values, with its reference ids checked against the database. */
async function resolveDetails(request: OpportunityDetails) {
  const activityTypes = await referenceData.resolveActivityTypes(compact(request.activityTypeIds));
  const causeTypes = await referenceData.resolveCauseTypes(compact(request.causeTypeIds));
  const physicalLevel = await referenceData.resolvePhysicalLevel(request.physicalLevelCode!);
  const columns: Partial<OpportunityRow> = {
    title: request.title!.trim(),
    summary: request.summary!.trim(),
    description: request.description!,
    whatYouWillDo: request.whatYouWillDo,
    impactDescription: request.impactDescription,
    corporateFriendly: request.corporateFriendly,
    scheduleType: request.scheduleType!,
    environment: request.environment!,
    physicalLevelCode: physicalLevel.code,
    minimumAge: request.minimumAge,
    under18WithAdult: request.under18WithAdult,
    dbsRequired: request.dbsRequired,
    trainingRequired: request.trainingRequired,
    trainingDetails: request.trainingDetails,
    equipmentProvided: request.equipmentProvided,
    whatToBring: request.whatToBring,
    whatWeProvide: request.whatWeProvide,
    refreshmentsInfo: request.refreshmentsInfo,
    toiletsInfo: request.toiletsInfo,
    accessibilityInfo: request.accessibilityInfo,
    wheelchairAccessible: request.wheelchairAccessible,
    parkingInfo: request.parkingInfo,
    parkingAvailable: request.parkingAvailable,
    publicTransportInfo: request.publicTransportInfo,
    publicTransportNearby: request.publicTransportNearby,
    weatherDependent: request.weatherDependent,
    expensesInfo: request.expensesInfo,
    expensesCovered: request.expensesCovered,
    costType: request.costType!,
    costAmount: request.costType === 'FREE' ? null : request.costAmount,
    costDescription: request.costDescription,
    minGroupSize: request.minGroupSize,
    maxGroupSize: request.maxGroupSize,
    minNoticeDays: request.minNoticeDays,
    contactViaPlatform: request.contactViaPlatform,
    venueName: request.venueName,
    addressLine1: request.addressLine1,
    addressLine2: request.addressLine2,
    city: request.city,
    postcode: request.postcode,
    latitude: request.latitude,
    longitude: request.longitude,
    remote: request.remote,
  };
  return {
    columns,
    activityTypeIds: activityTypes.map((type) => type.id),
    causeTypeIds: causeTypes.map((type) => type.id),
    activityLabels: activityTypes.map((type) => type.label),
    causeLabels: causeTypes.map((type) => type.label),
  };
}

async function saveLinks(opportunityId: string, activityTypeIds: string[], causeTypeIds: string[]): Promise<void> {
  await referenceData.replaceLinks(
    'opportunity_activity_type',
    'opportunity_id',
    'activity_type_id',
    opportunityId,
    activityTypeIds,
  );
  await referenceData.replaceLinks('opportunity_cause_type', 'opportunity_id', 'cause_type_id', opportunityId, causeTypeIds);
}

/** Amounts compare by value, so 5 and 5.00 are the same amount. */
function differs(current: number | null, incoming: number | null): boolean {
  if (current === null && incoming === null) return false;
  if (current === null || incoming === null) return true;
  return Number(current) !== Number(incoming);
}

/**
 * The fields a volunteer would base a decision on. Changing any of them on an approved
 * listing sends it back for moderation.
 */
function isMaterialChange(current: OpportunityRow, request: OpportunityDetails): boolean {
  return (
    current.title !== request.title!.trim() ||
    current.summary !== request.summary!.trim() ||
    current.description !== request.description ||
    current.whatYouWillDo !== request.whatYouWillDo ||
    current.venueName !== request.venueName ||
    current.addressLine1 !== request.addressLine1 ||
    current.city !== request.city ||
    current.postcode !== request.postcode ||
    differs(current.latitude, request.latitude) ||
    differs(current.longitude, request.longitude) ||
    current.remote !== request.remote ||
    current.costType !== request.costType ||
    differs(current.costAmount, request.costAmount) ||
    current.minimumAge !== request.minimumAge ||
    current.dbsRequired !== request.dbsRequired ||
    current.trainingRequired !== request.trainingRequired ||
    current.minGroupSize !== request.minGroupSize ||
    current.maxGroupSize !== request.maxGroupSize ||
    current.environment !== request.environment ||
    current.physicalLevelCode !== request.physicalLevelCode ||
    current.wheelchairAccessible !== request.wheelchairAccessible
  );
}

async function replaceSkills(
  opportunityId: string,
  requested: { skill: string | null; required: boolean }[],
): Promise<void> {
  await query('delete from opportunity_skill where opportunity_id = $1', [opportunityId]);
  // The unique constraint is on (opportunity, skill), so duplicates are dropped here rather
  // than allowed to fail the insert.
  const seen = new Set<string>();
  for (const entry of requested) {
    const skill = entry.skill!.trim();
    if (skill === '' || seen.has(skill.toLowerCase())) {
      continue;
    }
    seen.add(skill.toLowerCase());
    await insert('opportunity_skill', { opportunityId, skill, required: entry.required });
  }
}

/**
 * The document behind the full-text index: title, summary, description, organisation name,
 * place, and the activity, cause and skill labels, so one tsvector covers free-text search.
 */
async function buildSearchText(
  opportunity: OpportunityRow,
  organisation: OrganisationRow,
  request: OpportunityDetails,
): Promise<string> {
  const parts: (string | null)[] = [
    opportunity.title,
    opportunity.summary,
    opportunity.description,
    opportunity.whatYouWillDo,
    opportunity.impactDescription,
    organisation.name,
    opportunity.city,
    opportunity.venueName,
  ];
  const labels = await query<{ label: string }>(
    `select t.label from opportunity_activity_type l join activity_type t on t.id = l.activity_type_id
      where l.opportunity_id = $1
     union all
     select t.label from opportunity_cause_type l join cause_type t on t.id = l.cause_type_id
      where l.opportunity_id = $1`,
    [opportunity.id],
  );
  parts.push(...labels.map((row) => row.label));
  for (const skill of compact(request.skills)) {
    parts.push(skill.skill);
  }
  return parts
    .filter((part): part is string => part !== null && part.trim() !== '')
    .map((part) => part + ' ')
    .join('')
    .trim();
}

/** Batches the booked-capacity lookup so a slot list does not issue a query per slot. */
export async function toSlotResponses(
  slots: OpportunitySlotRow[],
  minNoticeDaysByOpportunity: (opportunityId: string) => number,
): Promise<OpportunitySlotResponse[]> {
  if (slots.length === 0) {
    return [];
  }
  const booked = await bookedCapacityBySlotIds(slots.map((slot) => slot.id));
  const date = today();
  return slots.map((slot) =>
    toSlotResponse(slot, booked.get(slot.id) ?? 0, date, minNoticeDaysByOpportunity(slot.opportunityId)),
  );
}

export async function detailOf(opportunity: OpportunityRow, privileged: boolean): Promise<OpportunityDetailResponse> {
  const organisation = await organisationOf(opportunity);
  const [activityTypes, causeTypes] = await Promise.all([
    referenceData.linkedActivityTypes('opportunity_activity_type', 'opportunity_id', [opportunity.id]),
    referenceData.linkedCauseTypes('opportunity_cause_type', 'opportunity_id', [opportunity.id]),
  ]);
  const skills = await query<OpportunitySkillRow>(
    'select * from opportunity_skill where opportunity_id = $1 order by skill, id',
    [opportunity.id],
  );
  const images = await query<OpportunityImageWithStatus>(
    `select i.*, m.moderation_status from opportunity_image i join media_asset m on m.id = i.media_id
      where i.opportunity_id = $1 order by i.sort_order asc, i.created_at, i.id`,
    [opportunity.id],
  );
  const upcoming = await findUpcomingOpen(opportunity.id, today());
  const shown = upcoming.slice(0, DETAIL_SLOT_LIMIT);
  const viewer = findPrincipal()?.id;
  const favourited =
    viewer !== undefined &&
    (await exists('select 1 from favourite_opportunity where user_id = $1 and opportunity_id = $2', [
      viewer,
      opportunity.id,
    ]));
  return toOpportunityDetail({
    opportunity,
    organisation,
    activityTypes: activityTypes.get(opportunity.id) ?? [],
    causeTypes: causeTypes.get(opportunity.id) ?? [],
    physicalLevel: await referenceData.physicalLevelDto(opportunity.physicalLevelCode),
    skills,
    images,
    upcomingSlots: await toSlotResponses(shown, () => opportunity.minNoticeDays),
    upcomingSlotCount: upcoming.length,
    favourited,
    privileged,
  });
}

async function isPrivileged(opportunity: OpportunityRow): Promise<boolean> {
  const viewer = findPrincipal()?.id;
  if (viewer === undefined) {
    return false;
  }
  return isPlatformAdmin() || (await access.isMember(viewer, opportunity.organisationId));
}

/** Every active member of the owning organisation hears about a moderation decision. */
async function notifyOrganisationMembers(
  opportunity: OpportunityRow,
  action: ModerationActionType,
  reason: string | null,
): Promise<void> {
  let type: NotificationType;
  let title: string;
  switch (action) {
    case 'APPROVE':
    case 'RESTORE':
      type = 'OPPORTUNITY_APPROVED';
      title = 'Your opportunity is live';
      break;
    case 'REJECT':
      type = 'OPPORTUNITY_REJECTED';
      title = 'Your opportunity was not approved';
      break;
    case 'REQUEST_CHANGES':
      type = 'OPPORTUNITY_CHANGES_REQUESTED';
      title = 'Changes requested on your opportunity';
      break;
    case 'SUSPEND':
      type = 'OPPORTUNITY_SUSPENDED';
      title = 'Your opportunity has been suspended';
      break;
    case 'ARCHIVE':
      type = 'OPPORTUNITY_SUSPENDED';
      title = 'Your opportunity has been archived';
      break;
    default:
      throw unsupported();
  }
  const body = reason === null || reason.trim() === '' ? opportunity.title : `${opportunity.title} - ${reason}`;
  const members = await query<{ userId: string }>(
    `select user_id from organisation_member where organisation_id = $1 and status = 'ACTIVE' order by created_at, id`,
    [opportunity.organisationId],
  );
  for (const member of members) {
    await dispatch({
      recipientUserId: member.userId,
      type,
      title,
      body,
      linkPath: `/opportunities/${opportunity.id}`,
      entityType: 'OPPORTUNITY',
      entityId: opportunity.id,
    });
  }
}

