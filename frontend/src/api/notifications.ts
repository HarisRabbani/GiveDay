import { apiClient } from './client';
import { toQuery } from './queryString';
import type { PageResponse } from './types';

export interface NotificationResponse {
  id: string;
  type: string;
  title: string;
  body: string | null;
  linkUrl: string | null;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
}

export const notificationsApi = {
  list: (params: { unreadOnly?: boolean; page?: number; pageSize?: number } = {}) =>
    apiClient.get<PageResponse<NotificationResponse>>(`/notifications?${toQuery(params)}`),
  unreadCount: () => apiClient.get<{ count: number }>('/notifications/unread-count'),
  markRead: (id: string) => apiClient.post<void>(`/notifications/${id}/read`),
  markAllRead: () => apiClient.post<void>('/notifications/read-all'),
  delete: (id: string) => apiClient.delete<void>(`/notifications/${id}`),
};
