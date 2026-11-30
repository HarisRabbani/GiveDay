import type {
  AccountStatus,
  AvailabilityPostStatus,
  AvailabilityPostType,
  BookingStatus,
  BudgetPreference,
  ContactPreference,
  CostFilter,
  CostType,
  EnvironmentPreference,
  EnvironmentType,
  InvitationStatus,
  MediaModerationStatus,
  MembershipStatus,
  ModerationActionType,
  ModerationStatus,
  OrganisationRole,
  OrganisationStatus,
  OrganisationType,
  PhysicalPreference,
  ReportEntityType,
  ReportStatus,
  ReviewDirection,
  ReviewStatus,
  ScheduleType,
  SlotStatus,
  TimeOfDay,
  WaitlistStatus,
} from './enums.js';
import type { LocalDate, LocalTime } from '../support/time.js';

/**
 * One interface per table, camel-cased column for column. `date` and `time` columns are
 * ISO strings, `timestamptz` columns are Dates and `numeric` columns are numbers.
 */

export interface ActivityTypeRow {
  id: string;
  code: string;
  label: string;
  description: string | null;
  sortOrder: number;
  active: boolean;
}

export type CauseTypeRow = ActivityTypeRow;

export interface PhysicalLevelRow {
  code: string;
  label: string;
  description: string | null;
  sortOrder: number;
}

export interface ReportReasonRow {
  code: string;
  label: string;
  description: string | null;
  sortOrder: number;
  active: boolean;
}

export interface AppUserRow {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string;
  telephone: string | null;
  emailVerified: boolean;
  status: AccountStatus;
  lastLoginAt: Date | null;
  anonymisedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string | null;
  version: number;
}

export interface NotificationPreferenceRow {
  userId: string;
  emailEnabled: boolean;
  emailBookings: boolean;
  emailMessages: boolean;
  emailInvitations: boolean;
  emailSavedSearches: boolean;
  emailReminders: boolean;
  emailModeration: boolean;
  emailReviews: boolean;
  updatedAt: Date;
  version: number;
}

export interface TokenRow {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface MediaAssetRow {
  id: string;
  storageKey: string;
  originalFilename: string | null;
  contentType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  moderationStatus: MediaModerationStatus;
  moderationReason: string | null;
  uploadedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  version: number;
}

export interface OrganisationRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  website: string | null;
  organisationType: OrganisationType;
  charityNumber: string | null;
  logoMediaId: string | null;
  publicEmail: string | null;
  publicTelephone: string | null;
  showPublicEmail: boolean;
  showPublicTelephone: boolean;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  postcode: string | null;
  latitude: number | null;
  longitude: number | null;
  status: OrganisationStatus;
  verificationNotes: string | null;
  verificationSubmittedAt: Date | null;
  verifiedAt: Date | null;
  rejectedAt: Date | null;
  lastConfirmedAt: Date | null;
  ratingAverage: number | null;
  ratingCount: number;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string | null;
  version: number;
}

export interface OrganisationMemberRow {
  id: string;
  organisationId: string;
  userId: string;
  orgRole: OrganisationRole;
  status: MembershipStatus;
  createdAt: Date;
  updatedAt: Date;
  version: number;
}

export interface OrganisationImageRow {
  id: string;
  organisationId: string;
  mediaId: string;
  caption: string | null;
  sortOrder: number;
  createdAt: Date;
}

export interface VolunteerProfileRow {
  userId: string;
  homeTown: string | null;
  postcodeArea: string | null;
  latitude: number | null;
  longitude: number | null;
  travelRadiusKm: number;
  bio: string | null;
  skills: string | null;
  accessibilityNotes: string | null;
  discoverable: boolean;
  shareContactWithVerified: boolean;
  participateInReputation: boolean;
  createdAt: Date;
  updatedAt: Date;
  version: number;
}

export interface OpportunityRow {
  id: string;
  organisationId: string;
  title: string;
  summary: string;
  description: string;
  whatYouWillDo: string | null;
  impactDescription: string | null;
  corporateFriendly: boolean;
  scheduleType: ScheduleType;
  environment: EnvironmentType;
  physicalLevelCode: string;
  minimumAge: number;
  under18WithAdult: boolean;
  dbsRequired: boolean;
  trainingRequired: boolean;
  trainingDetails: string | null;
  equipmentProvided: string | null;
  whatToBring: string | null;
  whatWeProvide: string | null;
  refreshmentsInfo: string | null;
  toiletsInfo: string | null;
  accessibilityInfo: string | null;
  wheelchairAccessible: boolean;
  parkingInfo: string | null;
  parkingAvailable: boolean;
  publicTransportInfo: string | null;
  publicTransportNearby: boolean;
  weatherDependent: boolean;
  expensesInfo: string | null;
  expensesCovered: boolean;
  costType: CostType;
  costAmount: number | null;
  costDescription: string | null;
  minGroupSize: number;
  maxGroupSize: number;
  minNoticeDays: number;
  contactViaPlatform: boolean;
  venueName: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  postcode: string | null;
  latitude: number | null;
  longitude: number | null;
  remote: boolean;
  moderationStatus: ModerationStatus;
  moderationReason: string | null;
  lastAvailabilityConfirmedAt: Date | null;
  submittedAt: Date | null;
  publishedAt: Date | null;
  archivedAt: Date | null;
  ratingAverage: number | null;
  ratingCount: number;
  searchText: string | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string | null;
  version: number;
}

export interface OpportunitySkillRow {
  id: string;
  opportunityId: string;
  skill: string;
  required: boolean;
}

export interface OpportunityImageRow {
  id: string;
  opportunityId: string;
  mediaId: string;
  caption: string | null;
  sortOrder: number;
  primaryImage: boolean;
  createdAt: Date;
}

export interface OpportunitySlotRow {
  id: string;
  opportunityId: string;
  slotDate: LocalDate;
  startTime: LocalTime;
  endTime: LocalTime;
  capacity: number;
  minAttendance: number | null;
  status: SlotStatus;
  waitlistEnabled: boolean;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  version: number;
}

export interface BookingRow {
  id: string;
  reference: string;
  opportunityId: string;
  slotId: string;
  organiserUserId: string;
  partySize: number;
  companyName: string | null;
  teamName: string | null;
  volunteerMessage: string | null;
  organisationResponse: string | null;
  status: BookingStatus;
  cancellationReason: string | null;
  requestedAt: Date;
  acceptedAt: Date | null;
  declinedAt: Date | null;
  withdrawnAt: Date | null;
  cancelledAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string | null;
  version: number;
}

export interface WaitlistEntryRow {
  id: string;
  slotId: string;
  userId: string;
  partySize: number;
  status: WaitlistStatus;
  notifiedAt: Date | null;
  invitedAt: Date | null;
  createdAt: Date;
  version: number;
}

export interface AvailabilityPostRow {
  id: string;
  creatorUserId: string;
  postType: AvailabilityPostType;
  companyName: string | null;
  teamName: string | null;
  volunteerCount: number;
  locationLabel: string;
  postcodeArea: string | null;
  latitude: number | null;
  longitude: number | null;
  travelRadiusKm: number;
  availableFrom: LocalDate;
  availableTo: LocalDate;
  earliestStartTime: LocalTime | null;
  latestFinishTime: LocalTime | null;
  transportNotes: string | null;
  budgetPreference: BudgetPreference;
  environmentPreference: EnvironmentPreference;
  physicalPreference: PhysicalPreference;
  introduction: string | null;
  contactPreference: ContactPreference;
  expiresAt: LocalDate;
  status: AvailabilityPostStatus;
  moderationReason: string | null;
  submittedAt: Date | null;
  approvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  version: number;
}

export interface ConversationRow {
  id: string;
  subject: string | null;
  organisationId: string | null;
  opportunityId: string | null;
  bookingId: string | null;
  availabilityPostId: string | null;
  createdAt: Date;
  updatedAt: Date;
  lastMessageAt: Date | null;
  version: number;
}

export interface ConversationParticipantRow {
  id: string;
  conversationId: string;
  userId: string;
  organisationId: string | null;
  joinedAt: Date;
  lastReadAt: Date | null;
}

export interface MessageRow {
  id: string;
  conversationId: string;
  senderUserId: string;
  body: string;
  createdAt: Date;
  deletedAt: Date | null;
}

export interface UserBlockRow {
  id: string;
  blockerUserId: string;
  blockedUserId: string;
  createdAt: Date;
}

export interface InvitationRow {
  id: string;
  organisationId: string;
  opportunityId: string;
  slotId: string | null;
  availabilityPostId: string;
  invitedByUserId: string;
  recipientUserId: string;
  conversationId: string | null;
  bookingId: string | null;
  message: string | null;
  status: InvitationStatus;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date;
  respondedAt: Date | null;
  version: number;
}

export interface ReviewRow {
  id: string;
  bookingId: string;
  direction: ReviewDirection;
  authorUserId: string;
  organisationId: string;
  opportunityId: string;
  subjectUserId: string | null;
  overallRating: number | null;
  communicationRating: number | null;
  organisationRating: number | null;
  accuracyRating: number | null;
  reliabilityRating: number | null;
  preparednessRating: number | null;
  comment: string | null;
  status: ReviewStatus;
  moderationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  version: number;
}

export interface SavedSearchRow {
  id: string;
  userId: string;
  name: string;
  textQuery: string | null;
  locationLabel: string | null;
  latitude: number | null;
  longitude: number | null;
  radiusKm: number | null;
  dateFrom: LocalDate | null;
  dateTo: LocalDate | null;
  timeOfDay: TimeOfDay | null;
  groupSize: number | null;
  costFilter: CostFilter | null;
  environment: EnvironmentType | null;
  physicalLevelCode: string | null;
  corporateFriendly: boolean | null;
  wheelchairAccessible: boolean | null;
  dbsRequired: boolean | null;
  remoteOnly: boolean | null;
  minDurationMinutes: number | null;
  maxDurationMinutes: number | null;
  alertsEnabled: boolean;
  lastNotifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  version: number;
}

export interface NotificationRow {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string | null;
  linkUrl: string | null;
  entityType: string | null;
  entityId: string | null;
  readAt: Date | null;
  createdAt: Date;
}

export interface ContentReportRow {
  id: string;
  reporterUserId: string;
  entityType: ReportEntityType;
  entityId: string;
  reasonCode: string;
  details: string | null;
  status: ReportStatus;
  adminNotes: string | null;
  handledByUserId: string | null;
  handledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  version: number;
}

export interface ModerationActionRow {
  id: string;
  adminUserId: string;
  entityType: string;
  entityId: string;
  action: ModerationActionType;
  previousState: string | null;
  newState: string | null;
  reason: string | null;
  createdAt: Date;
}
