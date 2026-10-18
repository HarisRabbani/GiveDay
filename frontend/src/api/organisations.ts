import { apiClient } from './client';
import { toQuery } from './queryString';
import type {
  MembershipStatus,
  OrganisationRole,
  OrganisationStatus,
  OrganisationType,
  PageResponse,
} from './types';

export interface CreateOrganisationRequest {
  name: string;
  description?: string;
}

export interface UpdateOrganisationRequest {
  name: string;
  description?: string;
  website?: string;
  organisationType: OrganisationType;
  charityNumber?: string;
  publicEmail?: string;
  publicTelephone?: string;
  showPublicEmail: boolean;
  showPublicTelephone: boolean;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  postcode?: string;
  latitude?: number;
  longitude?: number;
}

export interface OrganisationResponse {
  id: string;
  slug: string;
  name: string;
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
  verificationSubmittedAt: string | null;
  verifiedAt: string | null;
  rejectedAt: string | null;
  ratingAverage: number | null;
  ratingCount: number;
  callerRole: OrganisationRole;
  createdAt: string;
  updatedAt: string;
}

export interface OrganisationSummaryResponse {
  id: string;
  slug: string;
  name: string;
  logoMediaId: string | null;
  status: OrganisationStatus;
  callerRole: OrganisationRole;
}

export interface PublicOrganisationResponse {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  website: string | null;
  organisationType: OrganisationType;
  logoMediaId: string | null;
  publicEmail: string | null;
  publicTelephone: string | null;
  city: string | null;
  postcode: string | null;
  latitude: number | null;
  longitude: number | null;
  ratingAverage: number | null;
  ratingCount: number;
}

export interface OrganisationMemberResponse {
  id: string;
  userId: string;
  displayName: string;
  email: string;
  orgRole: OrganisationRole;
  status: MembershipStatus;
  createdAt: string;
}

export interface InviteMemberRequest {
  email: string;
  orgRole: OrganisationRole;
}

export interface UpdateMemberRequest {
  orgRole?: OrganisationRole;
  status?: MembershipStatus;
}

export interface OrganisationDirectoryParams {
  q?: string;
  page?: number;
  pageSize?: number;
}

export const organisationsApi = {
  create: (request: CreateOrganisationRequest) =>
    apiClient.post<OrganisationResponse>('/organisations', request),
  mine: () => apiClient.get<OrganisationSummaryResponse[]>('/organisations/mine'),
  directory: (params: OrganisationDirectoryParams = {}) =>
    apiClient.get<PageResponse<PublicOrganisationResponse>>(`/organisations?${toQuery(params)}`),
  get: (id: string) => apiClient.get<OrganisationResponse>(`/organisations/${id}`),
  update: (id: string, request: UpdateOrganisationRequest) =>
    apiClient.put<OrganisationResponse>(`/organisations/${id}`, request),
  getPublic: (id: string) => apiClient.get<PublicOrganisationResponse>(`/organisations/${id}/public`),
  getPublicBySlug: (slug: string) => apiClient.get<PublicOrganisationResponse>(`/organisations/slug/${slug}`),
  submitForVerification: (id: string) =>
    apiClient.post<OrganisationResponse>(`/organisations/${id}/submit-verification`),
  // NOTE: the backend has a `SetOrganisationLogoRequest` DTO but (as of this writing) no
  // controller method wires it up yet. This call follows the same shape as the opportunity
  // image endpoints and will work once that one-line controller method is added.
  setLogo: (id: string, mediaId: string) =>
    apiClient.put<OrganisationResponse>(`/organisations/${id}/logo`, { mediaId }),
  members: (id: string, page = 0, pageSize?: number) =>
    apiClient.get<PageResponse<OrganisationMemberResponse>>(
      `/organisations/${id}/members?${toQuery({ page, pageSize })}`,
    ),
  inviteMember: (id: string, request: InviteMemberRequest) =>
    apiClient.post<OrganisationMemberResponse>(`/organisations/${id}/members`, request),
  updateMember: (id: string, memberId: string, request: UpdateMemberRequest) =>
    apiClient.patch<OrganisationMemberResponse>(`/organisations/${id}/members/${memberId}`, request),
  removeMember: (id: string, memberId: string) =>
    apiClient.delete<void>(`/organisations/${id}/members/${memberId}`),
};
