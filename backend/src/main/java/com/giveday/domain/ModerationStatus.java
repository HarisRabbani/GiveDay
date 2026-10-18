package com.giveday.domain;

/** {@code opportunity.moderation_status}. */
public enum ModerationStatus {
    DRAFT,
    PENDING_APPROVAL,
    CHANGES_REQUESTED,
    APPROVED,
    REJECTED,
    SUSPENDED,
    ARCHIVED,
    NEEDS_RECONFIRMATION
}
