package com.giveday.admin;

import com.giveday.domain.ModerationActionType;

import java.util.UUID;

/**
 * Records privileged moderation decisions.
 *
 * <p>Every approve, reject, request-changes, suspend, archive or restore must leave an
 * audit row naming the administrator, the entity, the state transition and the reason.
 * Services call this inside the same transaction as the state change, so the audit trail
 * cannot drift from what actually happened.
 */
public interface ModerationAudit {

    void record(UUID adminUserId, String entityType, UUID entityId, ModerationActionType action,
                String previousState, String newState, String reason);
}
