import { apiClient } from './client';
import { toQuery } from './queryString';
import type { ActivityType, CauseType, PhysicalLevel } from './reference';
import type { OpportunitySlotResponse } from './slots';
import type {
  CostType,
  EnvironmentType,
  ModerationStatus,
  OrganisationSummary,
  PageResponse,
  ScheduleType,
} from './types';

export interface OpportunitySkill {
  skill: string;
  required: boolean;
}

/** Every structured field of an opportunity; shared by create and update requests. */
export interface OpportunityDetailsRequest {
  title: string;
  summary: string;
  description: string;
  whatYouWillDo?: string;
  impactDescription?: string;
  activityTypeIds: string[];
  causeTypeIds: string[];
  skills?: OpportunitySkill[];
  corporateFriendly: boolean;
  scheduleType: ScheduleType;
  environment: EnvironmentType;
  physicalLevelCode: string;
  minimumAge: number;
  under18WithAdult: boolean;
  dbsRequired: boolean;
  trainingRequired: boolean;
  trainingDetails?: string;
  equipmentProvided?: string;
  whatToBring?: string;
  whatWeProvide?: string;
  refreshmentsInfo?: string;
  toiletsInfo?: string;
  accessibilityInfo?: string;
  wheelchairAccessible: boolean;
  parkingInfo?: string;
  parkingAvailable: boolean;
  publicTransportInfo?: string;
  publicTransportNearby: boolean;
  weatherDependent: boolean;
  expensesInfo?: string;
  expensesCovered: boolean;
  costType: CostType;
  costAmount?: number;
  costDescription?: string;
  minGroupSize: number;
  maxGroupSize: number;
  minNoticeDays: number;
  contactViaPlatform: boolean;
  venueName?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  postcode?: string;
  latitude?: number;
  longitude?: number;
  remote: boolean;
}

export interface OpportunityImageResponse {
  id: string;
  mediaId: string;
  caption: string | null;
  sortOrder: number;
  primaryImage: boolean;
  moderationStatus: string;
}

export interface OpportunityDetailResponse {
  id: string;
  organisation: OrganisationSummary;
  title: string;
  summary: string;
  description: string;
  whatYouWillDo: string | null;
  impactDescription: string | null;
  activityTypes: ActivityType[];
  causeTypes: CauseType[];
  requiredSkills: string[];
  optionalSkills: string[];
  corporateFriendly: boolean;
  scheduleType: ScheduleType;
  environment: EnvironmentType;
  physicalLevel: PhysicalLevel;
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
  publicEmail: string | null;
  publicTelephone: string | null;
  venueName: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  postcode: string | null;
  latitude: number | null;
  longitude: number | null;
  remote: boolean;
  images: OpportunityImageResponse[];
  primaryImageMediaId: string | null;
  upcomingSlots: OpportunitySlotResponse[];
  upcomingSlotCount: number;
  ratingAverage: number | null;
  ratingCount: number;
  favourited: boolean;
  moderationStatus: ModerationStatus;
  moderationReason: string | null;
  lastAvailabilityConfirmedAt: string | null;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Wraps the saved opportunity with a flag warning the caller that editing an approved
 *  opportunity's material fields has sent it back for re-moderation. */
export interface OpportunitySaveResponse {
  opportunity: OpportunityDetailResponse;
  returnedToPendingApproval: boolean;
}

export interface AttachOpportunityImageRequest {
  mediaId: string;
  caption?: string;
  primaryImage: boolean;
}

export const opportunitiesApi = {
  get: (id: string) => apiClient.get<OpportunityDetailResponse>(`/opportunities/${id}`),
  create: (organisationId: string, details: OpportunityDetailsRequest) =>
    apiClient.post<OpportunitySaveResponse>('/opportunities', { organisationId, details }),
  update: (id: string, details: OpportunityDetailsRequest) =>
    apiClient.put<OpportunitySaveResponse>(`/opportunities/${id}`, { details }),
  submit: (id: string) => apiClient.post<OpportunityDetailResponse>(`/opportunities/${id}/submit`),
  confirmAvailability: (id: string) =>
    apiClient.post<OpportunityDetailResponse>(`/opportunities/${id}/confirm-availability`),
  archive: (id: string) => apiClient.post<OpportunityDetailResponse>(`/opportunities/${id}/archive`),
  restore: (id: string) => apiClient.post<OpportunityDetailResponse>(`/opportunities/${id}/restore`),
  listForOrganisation: (orgId: string, status?: ModerationStatus, page = 0, pageSize?: number) =>
    apiClient.get<PageResponse<OpportunityDetailResponse>>(
      `/organisations/${orgId}/opportunities?${toQuery({ status, page, pageSize })}`,
    ),
  images: (id: string) => apiClient.get<OpportunityImageResponse[]>(`/opportunities/${id}/images`),
  attachImage: (id: string, request: AttachOpportunityImageRequest) =>
    apiClient.post<OpportunityImageResponse>(`/opportunities/${id}/images`, request),
  detachImage: (id: string, imageId: string) =>
    apiClient.delete<void>(`/opportunities/${id}/images/${imageId}`),
  makePrimaryImage: (id: string, imageId: string) =>
    apiClient.put<OpportunityImageResponse>(`/opportunities/${id}/images/${imageId}/primary`),
};
