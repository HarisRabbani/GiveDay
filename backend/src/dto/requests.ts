import {
  AVAILABILITY_POST_TYPES,
  BUDGET_PREFERENCES,
  CONTACT_PREFERENCES,
  COST_FILTERS,
  COST_TYPES,
  ENVIRONMENT_PREFERENCES,
  ENVIRONMENT_TYPES,
  MEMBERSHIP_STATUSES,
  ORGANISATION_ROLES,
  ORGANISATION_TYPES,
  PHYSICAL_PREFERENCES,
  PLATFORM_ROLES,
  REPORT_ENTITY_TYPES,
  REPORT_STATUSES,
  REVIEW_DIRECTIONS,
  SCHEDULE_TYPES,
  TIMES_OF_DAY,
} from '../domain/enums.js';
import { v, type Infer } from '../http/validation.js';

/**
 * Every request body the API accepts, with the same constraints the original request
 * records carried. Cross-field rules live in the services, as they did before.
 */

export const OpportunitySkillRequest = v.object({
  skill: v.string().notBlank().max(120),
  required: v.boolean(),
});

/** Every structured field of an opportunity, shared by the create and update requests. */
export const OpportunityDetailsRequest = v.object({
  title: v.string().notBlank().max(200),
  summary: v.string().notBlank().max(500),
  description: v.string().notBlank(),
  whatYouWillDo: v.string(),
  impactDescription: v.string(),
  activityTypeIds: v.set(v.uuid()).notEmpty(),
  causeTypeIds: v.set(v.uuid()).notEmpty(),
  skills: v.list(OpportunitySkillRequest),
  corporateFriendly: v.boolean(),
  scheduleType: v.enumOf(SCHEDULE_TYPES).notNull(),
  environment: v.enumOf(ENVIRONMENT_TYPES).notNull(),
  physicalLevelCode: v.string().notBlank(),
  minimumAge: v.int().min(0).max(120),
  under18WithAdult: v.boolean(),
  dbsRequired: v.boolean(),
  trainingRequired: v.boolean(),
  trainingDetails: v.string().max(1000),
  equipmentProvided: v.string().max(1000),
  whatToBring: v.string().max(1000),
  whatWeProvide: v.string().max(1000),
  refreshmentsInfo: v.string().max(1000),
  toiletsInfo: v.string().max(500),
  accessibilityInfo: v.string().max(1000),
  wheelchairAccessible: v.boolean(),
  parkingInfo: v.string().max(500),
  parkingAvailable: v.boolean(),
  publicTransportInfo: v.string().max(500),
  publicTransportNearby: v.boolean(),
  weatherDependent: v.boolean(),
  expensesInfo: v.string().max(1000),
  expensesCovered: v.boolean(),
  costType: v.enumOf(COST_TYPES).notNull(),
  costAmount: v.decimal(),
  costDescription: v.string().max(500),
  minGroupSize: v.int().min(1),
  maxGroupSize: v.int().min(1),
  minNoticeDays: v.int().min(0),
  contactViaPlatform: v.boolean(),
  venueName: v.string().max(200),
  addressLine1: v.string().max(200),
  addressLine2: v.string().max(200),
  city: v.string().max(120),
  postcode: v.string().max(16),
  latitude: v.decimal(),
  longitude: v.decimal(),
  remote: v.boolean(),
});
export type OpportunityDetails = NonNullable<Infer<typeof OpportunityDetailsRequest>>;

export const OpportunityCreateRequest = v.object({
  organisationId: v.uuid().notNull(),
  details: OpportunityDetailsRequest.notNull(),
});

export const OpportunityUpdateRequest = v.object({
  details: OpportunityDetailsRequest.notNull(),
});

/** One bookable date. Cross-field rules are enforced in the service. */
export const SlotCreateRequest = v.object({
  date: v.date().notNull(),
  startTime: v.time().notNull(),
  endTime: v.time().notNull(),
  capacity: v.int().min(1),
  minAttendance: v.integer().min(1),
  waitlistEnabled: v.boolean(),
  notes: v.string().max(1000),
});
export type SlotRequest = NonNullable<Infer<typeof SlotCreateRequest>>;

export const SlotUpdateRequest = SlotCreateRequest;

/** A recurrence-style request, expanded into individual slot rows. */
export const SlotGenerateRequest = v.object({
  startDate: v.date().notNull(),
  endDate: v.date().notNull(),
  /** ISO day-of-week values, 1 = Monday through 7 = Sunday. */
  weekdays: v.set(v.integer()).notEmpty(),
  startTime: v.time().notNull(),
  endTime: v.time().notNull(),
  capacity: v.int().min(1),
  minAttendance: v.integer().min(1),
  waitlistEnabled: v.boolean(),
  notes: v.string().max(1000),
});
export type SlotGenerate = NonNullable<Infer<typeof SlotGenerateRequest>>;

export const AttachOpportunityImageRequest = v.object({
  mediaId: v.uuid().notNull(),
  caption: v.string().max(255),
  primaryImage: v.boolean(),
});

export const AttachOrganisationImageRequest = v.object({
  mediaId: v.uuid().notNull(),
  caption: v.string().max(255),
  sortOrder: v.int(),
});

export const CreateOrganisationRequest = v.object({
  name: v.string().notBlank().max(200),
  description: v.string().max(4000),
});

export const UpdateOrganisationRequest = v.object({
  name: v.string().notBlank().max(200),
  description: v.string().max(4000),
  website: v.string().max(500),
  organisationType: v.enumOf(ORGANISATION_TYPES).notNull(),
  charityNumber: v.string().max(64),
  publicEmail: v.string().email().max(320),
  publicTelephone: v.string().max(40),
  showPublicEmail: v.boolean(),
  showPublicTelephone: v.boolean(),
  addressLine1: v.string().max(200),
  addressLine2: v.string().max(200),
  city: v.string().max(120),
  postcode: v.string().max(16),
  latitude: v.decimal().decimalMin('-90').decimalMax('90'),
  longitude: v.decimal().decimalMin('-180').decimalMax('180'),
});

export const InviteMemberRequest = v.object({
  email: v.string().notBlank().email(),
  orgRole: v.enumOf(ORGANISATION_ROLES).notNull(),
});

/** Either field may be omitted (null) to leave that attribute unchanged. */
export const UpdateMemberRequest = v.object({
  orgRole: v.enumOf(ORGANISATION_ROLES),
  status: v.enumOf(MEMBERSHIP_STATUSES),
});

/** A volunteer asking for a place on a date. */
export const BookingRequest = v.object({
  opportunityId: v.uuid().notNull(),
  slotId: v.uuid().notNull(),
  partySize: v.int().min(1),
  companyName: v.string().max(200),
  teamName: v.string().max(200),
  volunteerMessage: v.string().max(2000),
});
export type BookingRequestBody = NonNullable<Infer<typeof BookingRequest>>;

/** Cancelling a confirmed booking always requires a reason, for the other side. */
export const BookingCancelRequest = v.object({
  cancellationReason: v.string().notBlank().max(1000),
});

/** An organisation's reply when accepting or declining a request. */
export const BookingDecisionRequest = v.object({
  organisationResponse: v.string().max(2000),
});

export const WaitlistJoinRequest = v.object({
  partySize: v.int().min(1),
});

/**
 * Every structured field of a volunteer availability post, shared by the create and
 * update requests.
 */
export const AvailabilityPostRequest = v.object({
  postType: v.enumOf(AVAILABILITY_POST_TYPES).notNull(),
  companyName: v.string().max(200),
  teamName: v.string().max(200),
  volunteerCount: v.int().min(1),
  locationLabel: v.string().notBlank().max(120),
  postcodeArea: v.string().max(12),
  latitude: v.decimal(),
  longitude: v.decimal(),
  travelRadiusKm: v.int().min(1).max(500),
  availableFrom: v.date().notNull(),
  availableTo: v.date().notNull(),
  weekdays: v.set(v.integer()).notEmpty(),
  earliestStartTime: v.time(),
  latestFinishTime: v.time(),
  transportNotes: v.string().max(1000),
  budgetPreference: v.enumOf(BUDGET_PREFERENCES).notNull(),
  environmentPreference: v.enumOf(ENVIRONMENT_PREFERENCES).notNull(),
  physicalPreference: v.enumOf(PHYSICAL_PREFERENCES).notNull(),
  introduction: v.string().max(2000),
  contactPreference: v.enumOf(CONTACT_PREFERENCES).notNull(),
  expiresAt: v.date().notNull(),
  activityTypeIds: v.set(v.uuid()).notEmpty(),
  causeTypeIds: v.set(v.uuid()),
  skills: v.list(v.string().notBlank().max(120)),
});
export type AvailabilityPostBody = NonNullable<Infer<typeof AvailabilityPostRequest>>;

/** An organisation inviting the creator of an availability post to one of its opportunities. */
export const InvitationSendRequest = v.object({
  organisationId: v.uuid().notNull(),
  opportunityId: v.uuid().notNull(),
  availabilityPostId: v.uuid().notNull(),
  slotId: v.uuid(),
  message: v.string().max(2000),
});
export type InvitationSendBody = NonNullable<Infer<typeof InvitationSendRequest>>;

/** A plain-text message body. Never interpreted as HTML on any layer. */
export const SendMessageRequest = v.object({
  body: v.string().notBlank().max(4000),
});

/**
 * Starts or finds a conversation. Exactly one of `opportunityId`, `bookingId` or
 * `invitationId` identifies what it is about; `message` is an optional opening message.
 */
export const StartConversationRequest = v.object({
  opportunityId: v.uuid(),
  bookingId: v.uuid(),
  invitationId: v.uuid(),
  message: v.string().max(4000),
});

export const BlockUserRequest = v.object({
  userId: v.uuid().notNull(),
});

export const ContentReportRequest = v.object({
  entityType: v.enumOf(REPORT_ENTITY_TYPES).notNull(),
  entityId: v.uuid().notNull(),
  reasonCode: v.string().notBlank(),
  details: v.string().max(2000),
});
export type ContentReportBody = NonNullable<Infer<typeof ContentReportRequest>>;

/**
 * A review of one side of a completed booking. Which ratings are required depends on the
 * direction, a cross-field rule the review service checks.
 */
export const ReviewRequest = v.object({
  bookingId: v.uuid().notNull(),
  direction: v.enumOf(REVIEW_DIRECTIONS).notNull(),
  overallRating: v.integer(),
  communicationRating: v.integer(),
  organisationRating: v.integer(),
  accuracyRating: v.integer(),
  reliabilityRating: v.integer(),
  preparednessRating: v.integer(),
  comment: v.string().max(4000),
});
export type ReviewBody = NonNullable<Infer<typeof ReviewRequest>>;

/**
 * The structured filter values behind a saved search, shaped like the search criteria
 * rather than a URL so a saved search survives changes to the search UI.
 */
export const SavedSearchRequest = v.object({
  name: v.string().notBlank().max(120),
  textQuery: v.string().max(255),
  locationLabel: v.string().max(120),
  latitude: v.decimal(),
  longitude: v.decimal(),
  radiusKm: v.integer(),
  dateFrom: v.date(),
  dateTo: v.date(),
  timeOfDay: v.enumOf(TIMES_OF_DAY),
  groupSize: v.integer(),
  costFilter: v.enumOf(COST_FILTERS),
  environment: v.enumOf(ENVIRONMENT_TYPES),
  physicalLevelCode: v.string(),
  corporateFriendly: v.nullableBoolean(),
  wheelchairAccessible: v.nullableBoolean(),
  dbsRequired: v.nullableBoolean(),
  remoteOnly: v.nullableBoolean(),
  minDurationMinutes: v.integer(),
  maxDurationMinutes: v.integer(),
  activityTypeIds: v.set(v.uuid()),
  causeTypeIds: v.set(v.uuid()),
  alertsEnabled: v.boolean(),
});
export type SavedSearchBody = NonNullable<Infer<typeof SavedSearchRequest>>;

/** Everything a volunteer may change about themselves. No precise address, by design. */
export const VolunteerProfileUpdateRequest = v.object({
  displayName: v.string().notBlank().max(120),
  telephone: v.string().max(40),
  homeTown: v.string().max(120),
  postcodeArea: v.string().max(12),
  latitude: v.decimal(),
  longitude: v.decimal(),
  travelRadiusKm: v.integer().notNull().min(1).max(500),
  bio: v.string().max(2000),
  skills: v.string().max(1000),
  accessibilityNotes: v.string().max(1000),
  discoverable: v.boolean(),
  shareContactWithVerified: v.boolean(),
  participateInReputation: v.boolean(),
  activityTypeIds: v.set(v.uuid()),
  causeTypeIds: v.set(v.uuid()),
});
export type VolunteerProfileUpdate = NonNullable<Infer<typeof VolunteerProfileUpdateRequest>>;

export const NotificationPreferencesUpdateRequest = v.object({
  emailEnabled: v.boolean(),
  emailBookings: v.boolean(),
  emailMessages: v.boolean(),
  emailInvitations: v.boolean(),
  emailSavedSearches: v.boolean(),
  emailReminders: v.boolean(),
  emailModeration: v.boolean(),
  emailReviews: v.boolean(),
});
export type NotificationPreferencesUpdate = NonNullable<Infer<typeof NotificationPreferencesUpdateRequest>>;

/**
 * Body for every admin moderation decision. Whether `reason` is required depends on the
 * action, which the moderation policy enforces.
 */
export const ModerationDecisionRequest = v.object({
  reason: v.string(),
});

export const ReportStatusUpdateRequest = v.object({
  status: v.enumOf(REPORT_STATUSES).notNull(),
  adminNotes: v.string(),
});

/** Grants or revokes one platform role on one account. */
export const ChangeRoleRequest = v.object({
  role: v.enumOf(PLATFORM_ROLES).notNull(),
  grant: v.nullableBoolean().notNull(),
  reason: v.string().max(1000),
});

