/**
 * Domain enumerations. Each list matches its column's CHECK constraint exactly - the
 * database is the contract, and these values are what it permits.
 */

export const ACCOUNT_STATUSES = ['ACTIVE', 'SUSPENDED', 'DISABLED'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const PLATFORM_ROLES = ['VOLUNTEER', 'ORGANISATION', 'PLATFORM_ADMIN'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const AVAILABILITY_POST_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'CHANGES_REQUESTED',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'SUSPENDED',
  'ARCHIVED',
] as const;
export type AvailabilityPostStatus = (typeof AVAILABILITY_POST_STATUSES)[number];

export const AVAILABILITY_POST_TYPES = ['INDIVIDUAL', 'TEAM'] as const;
export type AvailabilityPostType = (typeof AVAILABILITY_POST_TYPES)[number];

export const BOOKING_STATUSES = [
  'REQUESTED',
  'ACCEPTED',
  'DECLINED',
  'WITHDRAWN',
  'CANCELLED',
  'COMPLETED',
  'NO_SHOW',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BUDGET_PREFERENCES = ['ANY', 'FREE_ONLY', 'WILLING_TO_PAY'] as const;
export type BudgetPreference = (typeof BUDGET_PREFERENCES)[number];

export const CONTACT_PREFERENCES = ['PLATFORM', 'PLATFORM_THEN_EMAIL'] as const;
export type ContactPreference = (typeof CONTACT_PREFERENCES)[number];

export const COST_FILTERS = ['FREE', 'OPTIONAL_DONATION', 'PAID'] as const;
export type CostFilter = (typeof COST_FILTERS)[number];

export const COST_TYPES = ['FREE', 'OPTIONAL_DONATION', 'PER_PERSON', 'PER_GROUP', 'OTHER'] as const;
export type CostType = (typeof COST_TYPES)[number];

export const ENVIRONMENT_PREFERENCES = ['ANY', 'INDOOR', 'OUTDOOR', 'MIXED', 'REMOTE'] as const;
export type EnvironmentPreference = (typeof ENVIRONMENT_PREFERENCES)[number];

export const ENVIRONMENT_TYPES = ['INDOOR', 'OUTDOOR', 'MIXED', 'REMOTE'] as const;
export type EnvironmentType = (typeof ENVIRONMENT_TYPES)[number];

export const INVITATION_STATUSES = ['PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'EXPIRED'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export const MEDIA_MODERATION_STATUSES = ['PENDING_APPROVAL', 'APPROVED', 'REJECTED'] as const;
export type MediaModerationStatus = (typeof MEDIA_MODERATION_STATUSES)[number];

export const MEMBERSHIP_STATUSES = ['ACTIVE', 'INVITED', 'SUSPENDED', 'REMOVED'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const MODERATION_ACTION_TYPES = [
  'APPROVE',
  'REJECT',
  'REQUEST_CHANGES',
  'SUSPEND',
  'ARCHIVE',
  'RESTORE',
  'GRANT_ROLE',
  'REVOKE_ROLE',
] as const;
export type ModerationActionType = (typeof MODERATION_ACTION_TYPES)[number];

export const MODERATION_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'CHANGES_REQUESTED',
  'APPROVED',
  'REJECTED',
  'SUSPENDED',
  'ARCHIVED',
  'NEEDS_RECONFIRMATION',
] as const;
export type ModerationStatus = (typeof MODERATION_STATUSES)[number];

export const ORGANISATION_ROLES = ['ADMIN', 'MEMBER'] as const;
export type OrganisationRole = (typeof ORGANISATION_ROLES)[number];

export const ORGANISATION_STATUSES = [
  'DRAFT',
  'PENDING_VERIFICATION',
  'CHANGES_REQUESTED',
  'VERIFIED',
  'REJECTED',
  'SUSPENDED',
] as const;
export type OrganisationStatus = (typeof ORGANISATION_STATUSES)[number];

export const ORGANISATION_TYPES = [
  'CHARITY',
  'COMMUNITY_GROUP',
  'SOCIAL_ENTERPRISE',
  'CIC',
  'PUBLIC_SECTOR',
  'OTHER',
] as const;
export type OrganisationType = (typeof ORGANISATION_TYPES)[number];

export const PHYSICAL_PREFERENCES = ['ANY', 'LIGHT', 'MODERATE', 'DEMANDING'] as const;
export type PhysicalPreference = (typeof PHYSICAL_PREFERENCES)[number];

export const REPORT_ENTITY_TYPES = [
  'ORGANISATION',
  'OPPORTUNITY',
  'AVAILABILITY_POST',
  'REVIEW',
  'MESSAGE',
  'USER',
] as const;
export type ReportEntityType = (typeof REPORT_ENTITY_TYPES)[number];

export const REPORT_STATUSES = ['OPEN', 'INVESTIGATING', 'ACTIONED', 'DISMISSED'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REVIEW_DIRECTIONS = ['VOLUNTEER_TO_ORGANISATION', 'ORGANISATION_TO_VOLUNTEER'] as const;
export type ReviewDirection = (typeof REVIEW_DIRECTIONS)[number];

export const REVIEW_STATUSES = ['PUBLISHED', 'SUSPENDED', 'REMOVED'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const SCHEDULE_TYPES = ['ONE_OFF', 'RECURRING'] as const;
export type ScheduleType = (typeof SCHEDULE_TYPES)[number];

export const SLOT_STATUSES = ['OPEN', 'CLOSED', 'CANCELLED'] as const;
export type SlotStatus = (typeof SLOT_STATUSES)[number];

export const TIMES_OF_DAY = ['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY'] as const;
export type TimeOfDay = (typeof TIMES_OF_DAY)[number];

export const WAITLIST_STATUSES = ['WAITING', 'INVITED', 'CONVERTED', 'CANCELLED'] as const;
export type WaitlistStatus = (typeof WAITLIST_STATUSES)[number];
