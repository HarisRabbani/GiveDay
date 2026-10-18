import { apiClient } from './client';
import { toQuery } from './queryString';
import type { ActivityType, CauseType } from './reference';
import type { PageResponse, VolunteerSummary } from './types';

export type AvailabilityPostType = 'INDIVIDUAL' | 'TEAM';
export type BudgetPreference = 'ANY' | 'FREE_ONLY' | 'WILLING_TO_PAY';
export type EnvironmentPreference = 'ANY' | 'INDOOR' | 'OUTDOOR' | 'MIXED' | 'REMOTE';
export type PhysicalPreference = 'ANY' | 'LIGHT' | 'MODERATE' | 'DEMANDING';
export type ContactPreference = 'PLATFORM' | 'PLATFORM_THEN_EMAIL';
export type AvailabilityPostSort = 'SOONEST' | 'DISTANCE' | 'NEWEST' | 'GROUP_SIZE';
export type AvailabilityPostStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'SUSPENDED'
  | 'ARCHIVED';

/**
 * A volunteer availability post as it appears in an organisation's discovery results.
 * Carries no residential address or contact details for the creator beyond their display
 * name — an organisation reaches a volunteer by inviting them, never directly.
 */
export interface AvailabilityPostCardResponse {
  id: string;
  creator: VolunteerSummary;
  postType: AvailabilityPostType;
  companyName: string | null;
  teamName: string | null;
  volunteerCount: number;
  locationLabel: string;
  postcodeArea: string | null;
  latitude: number | null;
  longitude: number | null;
  travelRadiusKm: number;
  distanceKm: number | null;
  availableFrom: string;
  availableTo: string;
  weekdays: number[];
  earliestStartTime: string | null;
  latestFinishTime: string | null;
  budgetPreference: BudgetPreference;
  environmentPreference: EnvironmentPreference;
  physicalPreference: PhysicalPreference;
  introduction: string | null;
  contactPreference: ContactPreference;
  activityTypes: ActivityType[];
  causeTypes: CauseType[];
  skills: string[];
}

/** Mirrors the query parameters accepted by `GET /api/availability-posts/search`. */
export interface AvailabilityPostSearchParams {
  organisationId: string;
  q?: string;
  location?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  dateFrom?: string;
  dateTo?: string;
  weekdays?: number[];
  minVolunteers?: number;
  maxVolunteers?: number;
  activityTypeIds?: string[];
  causeTypeIds?: string[];
  skills?: string[];
  budgetPreference?: BudgetPreference;
  environmentPreference?: EnvironmentPreference;
  physicalPreference?: PhysicalPreference;
  postType?: AvailabilityPostType;
  sort?: AvailabilityPostSort;
  page?: number;
  pageSize?: number;
}

export interface ResolvedAvailabilityLocation {
  name: string;
  latitude: number;
  longitude: number;
  radiusKm: number;
}

export interface AvailabilityPostSearchResponse {
  results: PageResponse<AvailabilityPostCardResponse>;
  resolvedLocation: ResolvedAvailabilityLocation | null;
  locationUnresolved: boolean;
}

/** Mirrors `AvailabilityPostRequest`; shared by create and update, both owned by the creating volunteer. */
export interface AvailabilityPostRequest {
  postType: AvailabilityPostType;
  companyName?: string;
  teamName?: string;
  volunteerCount?: number;
  locationLabel: string;
  postcodeArea?: string;
  latitude?: number;
  longitude?: number;
  travelRadiusKm?: number;
  availableFrom: string;
  availableTo: string;
  /** ISO day-of-week values, 1 = Monday through 7 = Sunday. */
  weekdays: number[];
  earliestStartTime?: string;
  latestFinishTime?: string;
  transportNotes?: string;
  budgetPreference: BudgetPreference;
  environmentPreference: EnvironmentPreference;
  physicalPreference: PhysicalPreference;
  introduction?: string;
  contactPreference: ContactPreference;
  expiresAt: string;
  activityTypeIds: string[];
  causeTypeIds?: string[];
  skills?: string[];
}

/** The full detail of a volunteer's own availability post, as returned by the `/mine` and single-post endpoints. */
export interface AvailabilityPostResponse {
  id: string;
  creator: VolunteerSummary;
  postType: AvailabilityPostType;
  companyName: string | null;
  teamName: string | null;
  volunteerCount: number;
  locationLabel: string;
  postcodeArea: string | null;
  latitude: number | null;
  longitude: number | null;
  travelRadiusKm: number | null;
  availableFrom: string;
  availableTo: string;
  weekdays: number[];
  earliestStartTime: string | null;
  latestFinishTime: string | null;
  transportNotes: string | null;
  budgetPreference: BudgetPreference;
  environmentPreference: EnvironmentPreference;
  physicalPreference: PhysicalPreference;
  introduction: string | null;
  contactPreference: ContactPreference;
  expiresAt: string;
  activityTypes: ActivityType[];
  causeTypes: CauseType[];
  skills: string[];
  status: AvailabilityPostStatus;
  moderationReason: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const availabilityPostsApi = {
  search: (params: AvailabilityPostSearchParams) =>
    apiClient.get<AvailabilityPostSearchResponse>(`/availability-posts/search?${toQuery(params)}`),
  mine: (page = 0, pageSize?: number) =>
    apiClient.get<PageResponse<AvailabilityPostResponse>>(
      `/availability-posts/mine?${toQuery({ page, pageSize })}`,
    ),
  get: (id: string) => apiClient.get<AvailabilityPostResponse>(`/availability-posts/${id}`),
  create: (request: AvailabilityPostRequest) =>
    apiClient.post<AvailabilityPostResponse>('/availability-posts', request),
  update: (id: string, request: AvailabilityPostRequest) =>
    apiClient.put<AvailabilityPostResponse>(`/availability-posts/${id}`, request),
  delete: (id: string) => apiClient.delete<void>(`/availability-posts/${id}`),
  submit: (id: string) => apiClient.post<AvailabilityPostResponse>(`/availability-posts/${id}/submit`),
  archive: (id: string) => apiClient.post<AvailabilityPostResponse>(`/availability-posts/${id}/archive`),
};
