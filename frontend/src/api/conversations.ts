import { apiClient } from './client';
import { toQuery } from './queryString';
import type { PageResponse } from './types';

export interface ParticipantSummary {
  id: string;
  displayName: string;
  organisationName: string | null;
}

export interface ConversationSummaryResponse {
  id: string;
  subject: string | null;
  contextType: string;
  contextId: string | null;
  otherParticipants: ParticipantSummary[];
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
}

export interface ConversationDetailResponse {
  id: string;
  subject: string | null;
  contextType: string;
  contextId: string | null;
  participants: ParticipantSummary[];
  createdAt: string;
}

export interface MessageResponse {
  id: string;
  conversationId: string;
  senderId: string;
  senderDisplayName: string;
  body: string;
  createdAt: string;
  mine: boolean;
}

export interface StartConversationRequest {
  opportunityId?: string;
  bookingId?: string;
  invitationId?: string;
  message?: string;
}

export const conversationsApi = {
  list: (page = 0, pageSize?: number) =>
    apiClient.get<PageResponse<ConversationSummaryResponse>>(`/conversations?${toQuery({ page, pageSize })}`),
  get: (id: string) => apiClient.get<ConversationDetailResponse>(`/conversations/${id}`),
  start: (request: StartConversationRequest) =>
    apiClient.post<ConversationDetailResponse>('/conversations/start', request),
  messages: (id: string, page = 0, pageSize?: number) =>
    apiClient.get<PageResponse<MessageResponse>>(
      `/conversations/${id}/messages?${toQuery({ page, pageSize })}`,
    ),
  sendMessage: (id: string, body: string) =>
    apiClient.post<MessageResponse>(`/conversations/${id}/messages`, { body }),
  markRead: (id: string) => apiClient.post<void>(`/conversations/${id}/read`),
  unreadCount: () => apiClient.get<{ count: number }>('/conversations/unread-count'),
};
