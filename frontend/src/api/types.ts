/** Shared response envelope for every paginated collection endpoint. */
export interface PageResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

/** A single field-level validation problem, as returned inside a Problem Details body. */
export interface FieldError {
  field: string;
  message: string;
}

export interface OrganisationMembership {
  id: string;
  name: string;
  role: string;
  status: string;
  verified: boolean;
}

export interface CurrentUser {
  id: string;
  email: string;
  displayName: string;
  telephone: string | null;
  roles: string[];
  emailVerified: boolean;
  status: string;
  organisations: OrganisationMembership[];
}

// Domain enums, mirroring `com.giveday.domain` string enums exactly (backend `CHECK`
// constraints define the permitted values). Shared here because they cross API modules.

export type OrganisationType =
  'CHARITY' | 'COMMUNITY_GROUP' | 'SOCIAL_ENTERPRISE' | 'CIC' | 'PUBLIC_SECTOR' | 'OTHER';
export type OrganisationStatus =
  'DRAFT' | 'PENDING_VERIFICATION' | 'CHANGES_REQUESTED' | 'VERIFIED' | 'REJECTED' | 'SUSPENDED';
export type OrganisationRole = 'ADMIN' | 'MEMBER';
export type MembershipStatus = 'ACTIVE' | 'INVITED' | 'SUSPENDED' | 'REMOVED';

export type ModerationStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'ARCHIVED'
  | 'NEEDS_RECONFIRMATION';
export type ScheduleType = 'ONE_OFF' | 'RECURRING';
export type EnvironmentType = 'INDOOR' | 'OUTDOOR' | 'MIXED' | 'REMOTE';
export type CostType = 'FREE' | 'OPTIONAL_DONATION' | 'PER_PERSON' | 'PER_GROUP' | 'OTHER';
export type SlotStatus = 'OPEN' | 'CLOSED' | 'CANCELLED';
export type MediaModerationStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';

export type BookingStatus =
  'REQUESTED' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW';
export type WaitlistStatus = 'WAITING' | 'INVITED' | 'CONVERTED' | 'CANCELLED';

// Search-only filter enums (`com.giveday.domain`, used solely as query parameters).
export type CostFilter = 'FREE' | 'OPTIONAL_DONATION' | 'PAID';
export type TimeOfDay = 'MORNING' | 'AFTERNOON' | 'EVENING' | 'FULL_DAY';

export interface VolunteerSummary {
  id: string;
  displayName: string;
}

export interface OrganisationSummary {
  id: string;
  name: string;
  slug: string;
  verified: boolean;
  logoMediaId: string | null;
  ratingAverage: number | null;
  ratingCount: number;
}

export interface OpportunitySummary {
  id: string;
  title: string;
  summary: string;
  city: string | null;
  postcode: string | null;
  venueName: string | null;
  remote: boolean;
  primaryImageMediaId: string | null;
}
