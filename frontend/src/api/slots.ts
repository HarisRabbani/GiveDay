import { apiClient } from './client';
import type { SlotStatus } from './types';

export interface OpportunitySlotResponse {
  id: string;
  opportunityId: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  capacity: number;
  bookedCount: number;
  remainingCapacity: number;
  minAttendance: number | null;
  status: SlotStatus;
  waitlistEnabled: boolean;
  bookable: boolean;
  /** Why it is not bookable, when it is not. Null when it is. */
  notBookableReason: 'PAST' | 'CANCELLED' | 'CLOSED' | 'TOO_SOON' | 'FULL' | null;
  notes: string | null;
}

export interface SlotCreateRequest {
  date: string;
  startTime: string;
  endTime: string;
  capacity: number;
  minAttendance?: number;
  waitlistEnabled: boolean;
  notes?: string;
}

export type SlotUpdateRequest = SlotCreateRequest;

export interface SlotGenerateRequest {
  startDate: string;
  endDate: string;
  /** ISO day-of-week values, 1 = Monday through 7 = Sunday. */
  weekdays: number[];
  startTime: string;
  endTime: string;
  capacity: number;
  minAttendance?: number;
  waitlistEnabled: boolean;
  notes?: string;
}

export interface SlotGenerateResponse {
  created: number;
  skipped: number;
  slots: OpportunitySlotResponse[];
}

export const slotsApi = {
  listPublic: (opportunityId: string, from?: string, to?: string) =>
    apiClient.get<OpportunitySlotResponse[]>(
      `/opportunities/${opportunityId}/slots?${new URLSearchParams({ ...(from && { from }), ...(to && { to }) })}`,
    ),
  listForOrganisation: (opportunityId: string) =>
    apiClient.get<OpportunitySlotResponse[]>(`/opportunities/${opportunityId}/slots/manage`),
  get: (id: string) => apiClient.get<OpportunitySlotResponse>(`/opportunity-slots/${id}`),
  create: (opportunityId: string, request: SlotCreateRequest) =>
    apiClient.post<OpportunitySlotResponse>(`/opportunities/${opportunityId}/slots`, request),
  generate: (opportunityId: string, request: SlotGenerateRequest) =>
    apiClient.post<SlotGenerateResponse>(`/opportunities/${opportunityId}/slots/generate`, request),
  update: (id: string, request: SlotUpdateRequest) =>
    apiClient.put<OpportunitySlotResponse>(`/opportunity-slots/${id}`, request),
  delete: (id: string) => apiClient.delete<void>(`/opportunity-slots/${id}`),
  cancel: (id: string) => apiClient.post<OpportunitySlotResponse>(`/opportunity-slots/${id}/cancel`),
  close: (id: string) => apiClient.post<OpportunitySlotResponse>(`/opportunity-slots/${id}/close`),
  open: (id: string) => apiClient.post<OpportunitySlotResponse>(`/opportunity-slots/${id}/open`),
};
