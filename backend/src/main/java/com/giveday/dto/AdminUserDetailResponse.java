package com.giveday.dto;

import com.giveday.domain.AccountStatus;
import com.giveday.domain.PlatformRole;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

public record AdminUserDetailResponse(
        UUID id,
        String email,
        String displayName,
        String telephone,
        boolean emailVerified,
        AccountStatus status,
        Set<PlatformRole> platformRoles,
        List<AdminUserOrganisationRef> organisations,
        long bookingsCount,
        long opportunitiesCreatedCount,
        long reportsFiledCount,
        Instant createdAt,
        Instant lastLoginAt) {
}
