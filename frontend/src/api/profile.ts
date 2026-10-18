import { apiClient } from './client';
import type { ActivityType, CauseType } from './reference';

export interface VolunteerProfileResponse {
  userId: string;
  displayName: string;
  email: string;
  telephone: string | null;
  homeTown: string | null;
  postcodeArea: string | null;
  latitude: number | null;
  longitude: number | null;
  travelRadiusKm: number;
  bio: string | null;
  skills: string | null;
  accessibilityNotes: string | null;
  discoverable: boolean;
  shareContactWithVerified: boolean;
  participateInReputation: boolean;
  activityTypes: ActivityType[];
  causeTypes: CauseType[];
}

export interface VolunteerProfileUpdateRequest {
  displayName: string;
  telephone?: string;
  homeTown?: string;
  postcodeArea?: string;
  latitude?: number;
  longitude?: number;
  travelRadiusKm: number;
  bio?: string;
  skills?: string;
  accessibilityNotes?: string;
  discoverable?: boolean;
  shareContactWithVerified?: boolean;
  participateInReputation?: boolean;
  activityTypeIds?: string[];
  causeTypeIds?: string[];
}

export interface NotificationPreferences {
  emailEnabled: boolean;
  emailBookings: boolean;
  emailMessages: boolean;
  emailInvitations: boolean;
  emailSavedSearches: boolean;
  emailReminders: boolean;
  emailModeration: boolean;
  emailReviews: boolean;
}

export const profileApi = {
  get: () => apiClient.get<VolunteerProfileResponse>('/profile'),
  update: (request: VolunteerProfileUpdateRequest) =>
    apiClient.put<VolunteerProfileResponse>('/profile', request),
  deleteAccount: () => apiClient.delete<void>('/profile'),
  exportUrl: () => '/api/profile/export',
  notificationPreferences: () => apiClient.get<NotificationPreferences>('/profile/notification-preferences'),
  updateNotificationPreferences: (request: Partial<NotificationPreferences>) =>
    apiClient.put<NotificationPreferences>('/profile/notification-preferences', request),
};
