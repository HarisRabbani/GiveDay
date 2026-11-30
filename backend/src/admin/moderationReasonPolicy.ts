import type { ModerationActionType } from '../domain/enums.js';
import { ApiException } from '../support/apiException.js';

/**
 * The one rule that applies to every moderation decision across every admin queue: a
 * reason is required for REJECT, REQUEST_CHANGES and SUSPEND, and optional for APPROVE,
 * ARCHIVE and RESTORE.
 */
export function requireReason(action: ModerationActionType, reason: string | null): void {
  const required = action === 'REJECT' || action === 'REQUEST_CHANGES' || action === 'SUSPEND';
  if (required && (reason === null || reason.trim() === '')) {
    throw ApiException.unprocessable('moderation.reason_required', 'Give a reason for this decision');
  }
}
