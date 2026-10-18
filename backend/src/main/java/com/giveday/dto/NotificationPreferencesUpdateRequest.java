package com.giveday.dto;

public record NotificationPreferencesUpdateRequest(
        boolean emailEnabled,
        boolean emailBookings,
        boolean emailMessages,
        boolean emailInvitations,
        boolean emailSavedSearches,
        boolean emailReminders,
        boolean emailModeration,
        boolean emailReviews) {
}
