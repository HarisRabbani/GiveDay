import { apiClient } from './client';
import { toQuery } from './queryString';
import type { OpportunitySlotResponse } from './slots';
import type {
  BookingStatus,
  OpportunitySummary,
  OrganisationSummary,
  PageResponse,
  VolunteerSummary,
  WaitlistStatus,
} from './types';

export interface BookingRequestInput {
  opportunityId: string;
  slotId: string;
  partySize: number;
  companyName?: string;
  teamName?: string;
  volunteerMessage?: string;
}

export interface BookingResponse {
  id: string;
  reference: string;
  status: BookingStatus;
  opportunity: OpportunitySummary;
  organisation: OrganisationSummary;
  slot: OpportunitySlotResponse;
  organiser: VolunteerSummary;
  partySize: number;
  companyName: string | null;
  teamName: string | null;
  volunteerMessage: string | null;
  organisationResponse: string | null;
  cancellationReason: string | null;
  hours: number;
  canWithdraw: boolean;
  canCancel: boolean;
  canAccept: boolean;
  canDecline: boolean;
  canComplete: boolean;
  canReview: boolean;
  conversationId: string | null;
  requestedAt: string;
  acceptedAt: string | null;
  declinedAt: string | null;
  withdrawnAt: string | null;
  cancelledAt: string | null;
  completedAt: string | null;
}

export interface VolunteeringHistoryResponse {
  bookingId: string;
  reference: string;
  organisationName: string;
  organisationId: string;
  opportunityTitle: string;
  opportunityId: string;
  date: string;
  startTime: string;
  endTime: string;
  partySize: number;
  hours: number;
  totalVolunteerHours: number;
  companyName: string | null;
  teamName: string | null;
  reviewed: boolean;
}

export interface WaitlistEntryResponse {
  id: string;
  slotId: string;
  volunteer: VolunteerSummary;
  partySize: number;
  status: WaitlistStatus;
  notifiedAt: string | null;
  createdAt: string;
}

export const bookingsApi = {
  request: (request: BookingRequestInput) => apiClient.post<BookingResponse>('/bookings', request),
  mine: (params: { status?: BookingStatus; upcoming?: boolean; page?: number; pageSize?: number } = {}) =>
    apiClient.get<PageResponse<BookingResponse>>(`/bookings/mine?${toQuery(params)}`),
  get: (id: string) => apiClient.get<BookingResponse>(`/bookings/${id}`),
  withdraw: (id: string) => apiClient.post<BookingResponse>(`/bookings/${id}/withdraw`),
  cancel: (id: string, cancellationReason: string) =>
    apiClient.post<BookingResponse>(`/bookings/${id}/cancel`, { cancellationReason }),
  accept: (id: string, organisationResponse?: string) =>
    apiClient.post<BookingResponse>(
      `/bookings/${id}/accept`,
      organisationResponse ? { organisationResponse } : undefined,
    ),
  decline: (id: string, organisationResponse?: string) =>
    apiClient.post<BookingResponse>(
      `/bookings/${id}/decline`,
      organisationResponse ? { organisationResponse } : undefined,
    ),
  complete: (id: string) => apiClient.post<BookingResponse>(`/bookings/${id}/complete`),
  markNoShow: (id: string) => apiClient.post<BookingResponse>(`/bookings/${id}/no-show`),
  calendarUrl: (id: string) => `/api/bookings/${id}/calendar.ics`,
  confirmationUrl: (id: string) => `/api/bookings/${id}/confirmation.pdf`,
  forOrganisation: (
    orgId: string,
    params: {
      status?: BookingStatus;
      from?: string;
      to?: string;
      opportunityId?: string;
      slotId?: string;
      page?: number;
      pageSize?: number;
    } = {},
  ) => apiClient.get<PageResponse<BookingResponse>>(`/organisations/${orgId}/bookings?${toQuery(params)}`),
  upcomingTeams: (orgId: string, page = 0, pageSize?: number) =>
    apiClient.get<PageResponse<BookingResponse>>(
      `/organisations/${orgId}/upcoming-teams?${toQuery({ page, pageSize })}`,
    ),
  history: (page = 0, pageSize?: number) =>
    apiClient.get<PageResponse<VolunteeringHistoryResponse>>(`/my/history?${toQuery({ page, pageSize })}`),
  joinWaitlist: (slotId: string, partySize = 1) =>
    apiClient.post<void>(`/opportunity-slots/${slotId}/waitlist`, { partySize }),
  leaveWaitlist: (slotId: string) => apiClient.delete<void>(`/opportunity-slots/${slotId}/waitlist`),
  listWaitlist: (slotId: string) =>
    apiClient.get<WaitlistEntryResponse[]>(`/opportunity-slots/${slotId}/waitlist`),
};
