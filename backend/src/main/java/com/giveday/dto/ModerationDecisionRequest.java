package com.giveday.dto;

/**
 * Body for every admin moderation decision endpoint. Whether {@code reason} is required
 * depends on the action being taken (REJECT, REQUEST_CHANGES and SUSPEND require one;
 * APPROVE, ARCHIVE and RESTORE do not) — the service layer enforces that, not validation
 * annotations here.
 */
public record ModerationDecisionRequest(String reason) {
}
