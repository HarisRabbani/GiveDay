package com.giveday.dto;

import com.giveday.domain.AccountStatus;
import com.giveday.domain.PlatformRole;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

public record AdminUserSummaryResponse(
        UUID id,
        String email,
        String displayName,
        AccountStatus status,
        Set<PlatformRole> platformRoles,
        Instant createdAt,
        Instant lastLoginAt) {
}
