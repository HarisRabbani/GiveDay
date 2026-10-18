import { apiClient } from './client';
import { toQuery } from './queryString';
import type { OpportunitySummary, OrganisationSummary, PageResponse, VolunteerSummary } from './types';

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN' | 'EXPIRED';

/** An organisation inviting the creator of an availability post to one of its opportunities. */
export interface InvitationResponse {
  id: string;
  organisation: OrganisationSummary;
  opportunity: OpportunitySummary;
  slotId: string | null;
  availabilityPostId: string;
  invitedBy: VolunteerSummary;
  recipient: VolunteerSummary;
  message: string | null;
  status: InvitationStatus;
  conversationId: string | null;
  bookingId: string | null;
  expiresAt: string;
  respondedAt: string | null;
  createdAt: string;
}

export interface SendInvitationRequest {
  organisationId: string;
  opportunityId: string;
  availabilityPostId: string;
  slotId?: string;
  message?: string;
}

export const invitationsApi = {
  send: (request: SendInvitationRequest) => apiClient.post<InvitationResponse>('/invitations', request),
  mine: (status?: InvitationStatus, page = 0, pageSize?: number) =>
    apiClient.get<PageResponse<InvitationResponse>>(
      `/invitations/mine?${toQuery({ status, page, pageSize })}`,
    ),
  forOrganisation: (orgId: string, status?: InvitationStatus, page = 0, pageSize?: number) =>
    apiClient.get<PageResponse<InvitationResponse>>(
      `/organisations/${orgId}/invitations?${toQuery({ status, page, pageSize })}`,
    ),
  get: (id: string) => apiClient.get<InvitationResponse>(`/invitations/${id}`),
  accept: (id: string) => apiClient.post<InvitationResponse>(`/invitations/${id}/accept`),
  decline: (id: string) => apiClient.post<InvitationResponse>(`/invitations/${id}/decline`),
  withdraw: (id: string) => apiClient.post<InvitationResponse>(`/invitations/${id}/withdraw`),
};
