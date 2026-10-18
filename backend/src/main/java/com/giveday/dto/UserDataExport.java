package com.giveday.dto;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

/**
 * The full "download my data" export for {@code GET /api/profile/export}. Deliberately
 * flat and self-contained rather than reusing the other response DTOs, so this shape
 * can grow independently as new personal data is added elsewhere in the platform.
 */
public record UserDataExport(
        UUID id,
        String email,
        String displayName,
        String telephone,
        Set<String> roles,
        boolean emailVerified,
        String status,
        Instant lastLoginAt,
        Instant createdAt,
        VolunteerProfileResponse volunteerProfile,
        NotificationPreferencesResponse notificationPreferences,
        Instant exportedAt) {
}
