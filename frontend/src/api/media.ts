import { apiClient } from './client';
import type { MediaModerationStatus } from './types';

export interface MediaResponse {
  id: string;
  contentType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  moderationStatus: MediaModerationStatus;
  url: string;
  thumbnailUrl: string | null;
  createdAt: string;
}

export const mediaApi = {
  /** Multipart upload; the backend field name is `file`. */
  upload: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiClient.postForm<MediaResponse>('/media', formData);
  },
  fileUrl: (id: string) => `/api/media/${id}/file`,
  thumbnailUrl: (id: string) => `/api/media/${id}/thumbnail`,
  delete: (id: string) => apiClient.delete<void>(`/media/${id}`),
};
