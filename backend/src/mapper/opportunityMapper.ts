import type { OpportunityRow, OpportunitySkillRow, OpportunitySlotRow, OrganisationRow } from '../domain/rows.js';
import type { ActivityTypeDto, CauseTypeDto, PhysicalLevelDto } from '../service/referenceDataService.js';
import { toOpportunityImageResponse, type OpportunityImageWithStatus } from '../service/mediaService.js';
import { daysBetween, isBefore, minutesBetween, type LocalDate } from '../support/time.js';
import { toOrganisationSummaryDto } from './organisationMapper.js';

/**
 * One bookable slot. `remainingCapacity` is derived from accepted bookings rather than
 * stored, so a caller always sees the live figure.
 */
export interface OpportunitySlotResponse {
  id: string;
  opportunityId: string;
  date: LocalDate;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  capacity: number;
  bookedCount: number;
  remainingCapacity: number;
  minAttendance: number | null;
  status: string;
  waitlistEnabled: boolean;
  bookable: boolean;
  /** Why it is not bookable: PAST, CANCELLED, CLOSED, TOO_SOON or FULL. Null when it is. */
  notBookableReason: string | null;
  notes: string | null;
}

/**
 * Why this slot cannot be booked, or null when it can. Ordered most-specific first, so a
 * full slot in the past reads as past rather than full. It must agree with the booking
 * endpoint: a slot reported as bookable that the endpoint then refuses sends the volunteer
 * into an error they could not have seen coming.
 */
export function notBookableReason(
  slot: OpportunitySlotRow,
  remaining: number,
  today: LocalDate,
  minNoticeDays: number,
): string | null {
  if (isBefore(slot.slotDate, today)) {
    return 'PAST';
  }
  if (slot.status !== 'OPEN') {
    return slot.status === 'CANCELLED' ? 'CANCELLED' : 'CLOSED';
  }
  if (daysBetween(today, slot.slotDate) < minNoticeDays) {
    return 'TOO_SOON';
  }
  if (remaining <= 0) {
    return 'FULL';
  }
  return null;
}

/**
 * @param bookedCount   capacity already consumed by accepted bookings on this slot
 * @param today         used to decide whether the slot is still bookable
 * @param minNoticeDays the owning opportunity's notice period
 */
export function toSlotResponse(
  slot: OpportunitySlotRow,
  bookedCount: number,
  today: LocalDate,
  minNoticeDays: number,
): OpportunitySlotResponse {
  const remaining = Math.max(0, slot.capacity - bookedCount);
  const reason = notBookableReason(slot, remaining, today, minNoticeDays);
  return {
    id: slot.id,
    opportunityId: slot.opportunityId,
    date: slot.slotDate,
    startTime: slot.startTime,
    endTime: slot.endTime,
    durationMinutes: minutesBetween(slot.startTime, slot.endTime),
    capacity: slot.capacity,
    bookedCount,
    remainingCapacity: remaining,
    minAttendance: slot.minAttendance,
    status: slot.status,
    waitlistEnabled: slot.waitlistEnabled,
    bookable: reason === null,
    notBookableReason: reason,
    notes: slot.notes,
  };
}

export interface OpportunityDetailParts {
  opportunity: OpportunityRow;
  organisation: OrganisationRow;
  activityTypes: ActivityTypeDto[];
  causeTypes: CauseTypeDto[];
  physicalLevel: PhysicalLevelDto | null;
  skills: OpportunitySkillRow[];
  images: OpportunityImageWithStatus[];
  upcomingSlots: OpportunitySlotResponse[];
  upcomingSlotCount: number;
  favourited: boolean;
  /**
   * True for a member of the owning organisation or a platform admin, who may see
   * unapproved images, the full contact details and the moderation reason.
   */
  privileged: boolean;
}

/**
 * Everything the detail page needs in one response. The public view is deliberately
 * narrower than the owner view: unapproved images are hidden, and the organisation's
 * email and telephone appear only where it has explicitly chosen to publish them.
 */
export function toOpportunityDetail(parts: OpportunityDetailParts) {
  const { opportunity, organisation, privileged } = parts;
  const visibleImages = parts.images
    .filter((image) => privileged || image.moderationStatus === 'APPROVED')
    .map((image, index) => ({ image, index }))
    .sort(
      (a, b) =>
        Number(b.image.primaryImage) - Number(a.image.primaryImage) ||
        a.image.sortOrder - b.image.sortOrder ||
        a.index - b.index,
    )
    .map(({ image }) => toOpportunityImageResponse(image));
  const showEmail = organisation.showPublicEmail || privileged;
  const showTelephone = organisation.showPublicTelephone || privileged;
  return {
    id: opportunity.id,
    organisation: toOrganisationSummaryDto(organisation),
    title: opportunity.title,
    summary: opportunity.summary,
    description: opportunity.description,
    whatYouWillDo: opportunity.whatYouWillDo,
    impactDescription: opportunity.impactDescription,
    activityTypes: parts.activityTypes,
    causeTypes: parts.causeTypes,
    requiredSkills: parts.skills.filter((skill) => skill.required).map((skill) => skill.skill),
    optionalSkills: parts.skills.filter((skill) => !skill.required).map((skill) => skill.skill),
    corporateFriendly: opportunity.corporateFriendly,
    scheduleType: opportunity.scheduleType,
    environment: opportunity.environment,
    physicalLevel: parts.physicalLevel,
    minimumAge: opportunity.minimumAge,
    under18WithAdult: opportunity.under18WithAdult,
    dbsRequired: opportunity.dbsRequired,
    trainingRequired: opportunity.trainingRequired,
    trainingDetails: opportunity.trainingDetails,
    equipmentProvided: opportunity.equipmentProvided,
    whatToBring: opportunity.whatToBring,
    whatWeProvide: opportunity.whatWeProvide,
    refreshmentsInfo: opportunity.refreshmentsInfo,
    toiletsInfo: opportunity.toiletsInfo,
    accessibilityInfo: opportunity.accessibilityInfo,
    wheelchairAccessible: opportunity.wheelchairAccessible,
    parkingInfo: opportunity.parkingInfo,
    parkingAvailable: opportunity.parkingAvailable,
    publicTransportInfo: opportunity.publicTransportInfo,
    publicTransportNearby: opportunity.publicTransportNearby,
    weatherDependent: opportunity.weatherDependent,
    expensesInfo: opportunity.expensesInfo,
    expensesCovered: opportunity.expensesCovered,
    costType: opportunity.costType,
    costAmount: opportunity.costAmount,
    costDescription: opportunity.costDescription,
    minGroupSize: opportunity.minGroupSize,
    maxGroupSize: opportunity.maxGroupSize,
    minNoticeDays: opportunity.minNoticeDays,
    contactViaPlatform: opportunity.contactViaPlatform,
    publicEmail: showEmail ? organisation.publicEmail : null,
    publicTelephone: showTelephone ? organisation.publicTelephone : null,
    venueName: opportunity.venueName,
    addressLine1: opportunity.addressLine1,
    addressLine2: opportunity.addressLine2,
    city: opportunity.city,
    postcode: opportunity.postcode,
    latitude: opportunity.latitude,
    longitude: opportunity.longitude,
    remote: opportunity.remote,
    images: visibleImages,
    primaryImageMediaId: visibleImages.length === 0 ? null : visibleImages[0].mediaId,
    upcomingSlots: parts.upcomingSlots,
    upcomingSlotCount: parts.upcomingSlotCount,
    ratingAverage: opportunity.ratingAverage,
    ratingCount: opportunity.ratingCount,
    favourited: parts.favourited,
    moderationStatus: opportunity.moderationStatus,
    moderationReason: privileged ? opportunity.moderationReason : null,
    lastAvailabilityConfirmedAt: opportunity.lastAvailabilityConfirmedAt,
    publishedAt: opportunity.publishedAt,
    archivedAt: opportunity.archivedAt,
    createdAt: opportunity.createdAt,
    updatedAt: opportunity.updatedAt,
  };
}

export type OpportunityDetailResponse = ReturnType<typeof toOpportunityDetail>;
