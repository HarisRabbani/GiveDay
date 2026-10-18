import { apiClient } from './client';
import { toQuery } from './queryString';
import type {
  CostType,
  MediaModerationStatus,
  MembershipStatus,
  ModerationStatus,
  OrganisationRole,
  OrganisationStatus,
  OrganisationType,
  PageResponse,
} from './types';

// Enums that mirror `com.giveday.domain` string enums exactly, used only by the admin
// area. Kept here rather than in `types.ts` because nothing outside `pages/admin` needs
// them yet.

export type AvailabilityPostStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'SUSPENDED'
  | 'ARCHIVED';

export type AvailabilityPostType = 'INDIVIDUAL' | 'TEAM';
export type BudgetPreference = 'ANY' | 'FREE_ONLY' | 'WILLING_TO_PAY';
export type ContactPreference = 'PLATFORM' | 'PLATFORM_THEN_EMAIL';
export type EnvironmentPreference = 'ANY' | 'INDOOR' | 'OUTDOOR' | 'MIXED' | 'REMOTE';
export type PhysicalPreference = 'ANY' | 'LIGHT' | 'MODERATE' | 'DEMANDING';

export type ReportStatus = 'OPEN' | 'INVESTIGATING' | 'ACTIONED' | 'DISMISSED';
export type ReportEntityType =
  'ORGANISATION' | 'OPPORTUNITY' | 'AVAILABILITY_POST' | 'REVIEW' | 'MESSAGE' | 'USER';

export type ReviewStatus = 'PUBLISHED' | 'SUSPENDED' | 'REMOVED';
export type ReviewDirection = 'VOLUNTEER_TO_ORGANISATION' | 'ORGANISATION_TO_VOLUNTEER';

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
export type PlatformRole = 'VOLUNTEER' | 'ORGANISATION' | 'PLATFORM_ADMIN';

export type ModerationActionType =
  'APPROVE' | 'REJECT' | 'REQUEST_CHANGES' | 'SUSPEND' | 'ARCHIVE' | 'RESTORE';

/** Body for every admin moderation decision endpoint. */
export interface ModerationDecisionRequest {
  reason?: string;
}

export interface AdminOverviewResponse {
  totalUsers: number;
  activeUsers: number;
  totalOrganisations: number;
  verifiedOrganisations: number;
  organisationsPendingVerification: number;
  totalOpportunities: number;
  approvedOpportunities: number;
  opportunitiesPendingApproval: number;
  availabilityPostsPendingApproval: number;
  mediaPendingApproval: number;
  openReports: number;
  upcomingBookings: number;
  bookingsThisMonth: number;
  reviewsPublished: number;
}

export interface AdminOrganisationResponse {
  id: string;
  name: string;
  slug: string;
  organisationType: OrganisationType;
  charityNumber: string | null;
  website: string | null;
  description: string | null;
  publicEmail: string | null;
  publicTelephone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  postcode: string | null;
  latitude: number | null;
  longitude: number | null;
  status: OrganisationStatus;
  verificationNotes: string | null;
  verificationSubmittedAt: string | null;
  verifiedAt: string | null;
  rejectedAt: string | null;
  adminCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOrganisationRefResponse {
  id: string;
  name: string;
  status: OrganisationStatus;
}

export interface AdminOpportunityResponse {
  id: string;
  title: string;
  summary: string;
  organisation: AdminOrganisationRefResponse;
  venueName: string | null;
  city: string | null;
  postcode: string | null;
  latitude: number | null;
  longitude: number | null;
  remote: boolean;
  costType: CostType;
  costAmount: number | null;
  costDescription: string | null;
  minGroupSize: number;
  maxGroupSize: number;
  activityTypes: string[];
  causeTypes: string[];
  slotCount: number;
  moderationStatus: ModerationStatus;
  moderationReason: string | null;
  submittedAt: string | null;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
}

export interface AdminAvailabilityPostResponse {
  id: string;
  postType: AvailabilityPostType;
  volunteerCount: number;
  locationLabel: string | null;
  postcodeArea: string | null;
  latitude: number | null;
  longitude: number | null;
  travelRadiusKm: number;
  availableFrom: string | null;
  availableTo: string | null;
  earliestStartTime: string | null;
  latestFinishTime: string | null;
  budgetPreference: BudgetPreference;
  environmentPreference: EnvironmentPreference;
  physicalPreference: PhysicalPreference;
  introduction: string | null;
  contactPreference: ContactPreference;
  expiresAt: string | null;
  status: AvailabilityPostStatus;
  moderationReason: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
  creatorDisplayName: string;
  createdAt: string;
}

export interface AdminMediaResponse {
  id: string;
  thumbnailUrl: string;
  uploaderDisplayName: string | null;
  originalFilename: string;
  contentType: string;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  moderationStatus: MediaModerationStatus;
  moderationReason: string | null;
  createdAt: string;
}

export interface AdminReportResponse {
  id: string;
  entityType: ReportEntityType;
  entityId: string;
  reportedEntitySummary: string;
  reasonCode: string;
  reasonLabel: string;
  details: string | null;
  reporterDisplayName: string;
  status: ReportStatus;
  adminNotes: string | null;
  handledByDisplayName: string | null;
  handledAt: string | null;
  createdAt: string;
}

export interface ReportStatusUpdateRequest {
  status: ReportStatus;
  adminNotes?: string;
}

export interface AdminReviewResponse {
  id: string;
  bookingId: string;
  direction: ReviewDirection;
  authorDisplayName: string;
  organisationName: string;
  opportunityTitle: string;
  subjectDisplayName: string | null;
  overallRating: number | null;
  communicationRating: number | null;
  organisationRating: number | null;
  accuracyRating: number | null;
  reliabilityRating: number | null;
  preparednessRating: number | null;
  comment: string | null;
  status: ReviewStatus;
  moderationReason: string | null;
  reported: boolean;
  createdAt: string;
}

export interface AdminUserOrganisationRef {
  id: string;
  name: string;
  orgRole: OrganisationRole;
  status: MembershipStatus;
}

export interface AdminUserSummaryResponse {
  id: string;
  email: string;
  displayName: string;
  status: AccountStatus;
  platformRoles: PlatformRole[];
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminUserDetailResponse {
  id: string;
  email: string;
  displayName: string;
  telephone: string | null;
  emailVerified: boolean;
  status: AccountStatus;
  platformRoles: PlatformRole[];
  organisations: AdminUserOrganisationRef[];
  bookingsCount: number;
  opportunitiesCreatedCount: number;
  reportsFiledCount: number;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminAuditEntryResponse {
  id: string;
  adminUserId: string;
  adminDisplayName: string;
  entityType: string;
  entityId: string;
  action: ModerationActionType;
  previousState: string | null;
  newState: string | null;
  reason: string | null;
  createdAt: string;
}

export interface AdminQueueParams {
  page?: number;
  pageSize?: number;
}

function decisionBody(reason?: string): ModerationDecisionRequest | undefined {
  return reason ? { reason } : undefined;
}

export const adminOverviewApi = {
  get: () => apiClient.get<AdminOverviewResponse>('/admin/overview'),
};

export const adminOrganisationsApi = {
  search: (params: AdminQueueParams & { status?: OrganisationStatus; q?: string } = {}) =>
    apiClient.get<PageResponse<AdminOrganisationResponse>>(`/admin/organisations?${toQuery(params)}`),
  get: (id: string) => apiClient.get<AdminOrganisationResponse>(`/admin/organisations/${id}`),
  approve: (id: string, reason?: string) =>
    apiClient.post<AdminOrganisationResponse>(`/admin/organisations/${id}/approve`, decisionBody(reason)),
  reject: (id: string, reason: string) =>
    apiClient.post<AdminOrganisationResponse>(`/admin/organisations/${id}/reject`, { reason }),
  requestChanges: (id: string, reason: string) =>
    apiClient.post<AdminOrganisationResponse>(`/admin/organisations/${id}/request-changes`, { reason }),
  suspend: (id: string, reason: string) =>
    apiClient.post<AdminOrganisationResponse>(`/admin/organisations/${id}/suspend`, { reason }),
  restore: (id: string, reason?: string) =>
    apiClient.post<AdminOrganisationResponse>(`/admin/organisations/${id}/restore`, decisionBody(reason)),
};

export const adminOpportunitiesApi = {
  search: (params: AdminQueueParams & { status?: ModerationStatus; q?: string } = {}) =>
    apiClient.get<PageResponse<AdminOpportunityResponse>>(`/admin/opportunities?${toQuery(params)}`),
  get: (id: string) => apiClient.get<AdminOpportunityResponse>(`/admin/opportunities/${id}`),
  approve: (id: string, reason?: string) =>
    apiClient.post<AdminOpportunityResponse>(`/admin/opportunities/${id}/approve`, decisionBody(reason)),
  reject: (id: string, reason: string) =>
    apiClient.post<AdminOpportunityResponse>(`/admin/opportunities/${id}/reject`, { reason }),
  requestChanges: (id: string, reason: string) =>
    apiClient.post<AdminOpportunityResponse>(`/admin/opportunities/${id}/request-changes`, { reason }),
  suspend: (id: string, reason: string) =>
    apiClient.post<AdminOpportunityResponse>(`/admin/opportunities/${id}/suspend`, { reason }),
  archive: (id: string, reason?: string) =>
    apiClient.post<AdminOpportunityResponse>(`/admin/opportunities/${id}/archive`, decisionBody(reason)),
  restore: (id: string, reason?: string) =>
    apiClient.post<AdminOpportunityResponse>(`/admin/opportunities/${id}/restore`, decisionBody(reason)),
};

export const adminAvailabilityPostsApi = {
  search: (params: AdminQueueParams & { status?: AvailabilityPostStatus } = {}) =>
    apiClient.get<PageResponse<AdminAvailabilityPostResponse>>(
      `/admin/availability-posts?${toQuery(params)}`,
    ),
  get: (id: string) => apiClient.get<AdminAvailabilityPostResponse>(`/admin/availability-posts/${id}`),
  approve: (id: string, reason?: string) =>
    apiClient.post<AdminAvailabilityPostResponse>(
      `/admin/availability-posts/${id}/approve`,
      decisionBody(reason),
    ),
  reject: (id: string, reason: string) =>
    apiClient.post<AdminAvailabilityPostResponse>(`/admin/availability-posts/${id}/reject`, { reason }),
  requestChanges: (id: string, reason: string) =>
    apiClient.post<AdminAvailabilityPostResponse>(`/admin/availability-posts/${id}/request-changes`, {
      reason,
    }),
  suspend: (id: string, reason: string) =>
    apiClient.post<AdminAvailabilityPostResponse>(`/admin/availability-posts/${id}/suspend`, { reason }),
};

export const adminMediaApi = {
  search: (params: AdminQueueParams & { status?: MediaModerationStatus } = {}) =>
    apiClient.get<PageResponse<AdminMediaResponse>>(`/admin/media?${toQuery(params)}`),
  approve: (id: string, reason?: string) =>
    apiClient.post<AdminMediaResponse>(`/admin/media/${id}/approve`, decisionBody(reason)),
  reject: (id: string, reason: string) =>
    apiClient.post<AdminMediaResponse>(`/admin/media/${id}/reject`, { reason }),
};

export const adminReportsApi = {
  search: (params: AdminQueueParams & { status?: ReportStatus } = {}) =>
    apiClient.get<PageResponse<AdminReportResponse>>(`/admin/reports?${toQuery(params)}`),
  get: (id: string) => apiClient.get<AdminReportResponse>(`/admin/reports/${id}`),
  updateStatus: (id: string, request: ReportStatusUpdateRequest) =>
    apiClient.post<AdminReportResponse>(`/admin/reports/${id}/status`, request),
};

export const adminReviewsApi = {
  search: (params: AdminQueueParams & { status?: ReviewStatus; reportedOnly?: boolean } = {}) =>
    apiClient.get<PageResponse<AdminReviewResponse>>(`/admin/reviews?${toQuery(params)}`),
  suspend: (id: string, reason: string) =>
    apiClient.post<AdminReviewResponse>(`/admin/reviews/${id}/suspend`, { reason }),
  restore: (id: string, reason?: string) =>
    apiClient.post<AdminReviewResponse>(`/admin/reviews/${id}/restore`, decisionBody(reason)),
  remove: (id: string, reason: string) =>
    apiClient.post<AdminReviewResponse>(`/admin/reviews/${id}/remove`, { reason }),
};

export const adminUsersApi = {
  search: (params: AdminQueueParams & { q?: string; status?: AccountStatus } = {}) =>
    apiClient.get<PageResponse<AdminUserSummaryResponse>>(`/admin/users?${toQuery(params)}`),
  get: (id: string) => apiClient.get<AdminUserDetailResponse>(`/admin/users/${id}`),
  suspend: (id: string, reason: string) =>
    apiClient.post<AdminUserDetailResponse>(`/admin/users/${id}/suspend`, { reason }),
  reactivate: (id: string, reason?: string) =>
    apiClient.post<AdminUserDetailResponse>(`/admin/users/${id}/reactivate`, decisionBody(reason)),
};

export const adminAuditApi = {
  search: (
    params: AdminQueueParams & { entityType?: string; entityId?: string; adminUserId?: string } = {},
  ) => apiClient.get<PageResponse<AdminAuditEntryResponse>>(`/admin/audit?${toQuery(params)}`),
};
