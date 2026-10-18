package com.giveday.dto;

import java.time.Instant;
import java.util.UUID;

/** One user blocked by the caller. */
public record BlockResponse(UUID id, UUID blockedUserId, String blockedDisplayName, Instant createdAt) {
}
