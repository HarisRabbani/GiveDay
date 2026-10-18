package com.giveday.admin;

import com.giveday.domain.ModerationActionType;
import com.giveday.support.ApiException;

/**
 * The one rule that applies to every moderation decision across every admin queue: a
 * reason is required for REJECT, REQUEST_CHANGES and SUSPEND, and optional for
 * APPROVE, ARCHIVE and RESTORE.
 */
final class ModerationReasonPolicy {

    private ModerationReasonPolicy() {
    }

    static void require(ModerationActionType action, String reason) {
        boolean required = action == ModerationActionType.REJECT
                || action == ModerationActionType.REQUEST_CHANGES
                || action == ModerationActionType.SUSPEND;
        if (required && (reason == null || reason.isBlank())) {
            throw ApiException.unprocessable("moderation.reason_required",
                    "Give a reason for this decision");
        }
    }
}
