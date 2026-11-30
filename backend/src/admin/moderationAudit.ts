import { findById, insert } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type { ModerationActionType } from '../domain/enums.js';
import type { ModerationActionRow } from '../domain/rows.js';
import { mapPage } from '../dto/page.js';
import type { Paging } from '../http/params.js';
import { ApiException } from '../support/apiException.js';

/**
 * The moderation audit trail. Every approve, reject, request-changes, suspend, archive,
 * restore and role change leaves a row naming the administrator, the entity, the state
 * transition and the reason. Callers record inside the same transaction as the state
 * change, so the trail cannot drift from what actually happened.
 */
export async function record(
  adminUserId: string,
  entityType: string,
  entityId: string,
  action: ModerationActionType,
  previousState: string | null,
  newState: string | null,
  reason: string | null,
): Promise<void> {
  const admin = await findById('app_user', adminUserId);
  if (!admin) {
    throw ApiException.notFound('Administrator');
  }
  await insert('moderation_action', {
    adminUserId,
    entityType,
    entityId,
    action,
    previousState,
    newState,
    reason,
  });
}

/** The audit trail, newest first, optionally narrowed by entity or administrator. */
export async function search(
  entityType: string | null,
  entityId: string | null,
  adminUserId: string | null,
  paging: Paging,
) {
  const page = await pagedQuery<ModerationActionRow & { adminDisplayName: string }>(
    `select a.*, u.display_name as admin_display_name from moderation_action a join app_user u on u.id = a.admin_user_id
      where ($1::text is null or a.entity_type = $1::text)
        and ($2::uuid is null or a.entity_id = $2::uuid)
        and ($3::uuid is null or a.admin_user_id = $3::uuid)`,
    [entityType, entityId, adminUserId],
    'a.created_at desc, a.id desc',
    paging,
  );
  return mapPage(page, (action) => ({
    id: action.id,
    adminUserId: action.adminUserId,
    adminDisplayName: action.adminDisplayName,
    entityType: action.entityType,
    entityId: action.entityId,
    action: action.action,
    previousState: action.previousState,
    newState: action.newState,
    reason: action.reason,
    createdAt: action.createdAt,
  }));
}
