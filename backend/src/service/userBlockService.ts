import { findById, insert, query, queryOne, transaction } from '../db/db.js';
import type { AppUserRow, UserBlockRow } from '../domain/rows.js';
import { ApiException } from '../support/apiException.js';

/** Volunteer- and organisation-side blocking: a blocked pairing may no longer message. */

type BlockWithName = UserBlockRow & { blockedDisplayName: string };

function toResponse(block: BlockWithName) {
  return {
    id: block.id,
    blockedUserId: block.blockedUserId,
    blockedDisplayName: block.blockedDisplayName,
    createdAt: block.createdAt,
  };
}

export async function block(userId: string, targetUserId: string) {
  return transaction(async () => {
    if (userId === targetUserId) {
      throw ApiException.badRequest('block.self', 'You cannot block yourself');
    }
    const target = await findById<AppUserRow>('app_user', targetUserId);
    if (!target) {
      throw ApiException.notFound('Account');
    }
    const existing = await queryOne<UserBlockRow>(
      'select * from user_block where blocker_user_id = $1 and blocked_user_id = $2',
      [userId, targetUserId],
    );
    if (existing) {
      return toResponse({ ...existing, blockedDisplayName: target.displayName });
    }
    if (!(await findById('app_user', userId))) {
      throw ApiException.notFound('Account');
    }
    const created = await insert<UserBlockRow>('user_block', {
      blockerUserId: userId,
      blockedUserId: targetUserId,
    } as UserBlockRow);
    return toResponse({ ...created, blockedDisplayName: target.displayName });
  });
}

export async function unblock(userId: string, targetUserId: string): Promise<void> {
  await query('delete from user_block where blocker_user_id = $1 and blocked_user_id = $2', [userId, targetUserId]);
}

export async function list(userId: string) {
  const rows = await query<BlockWithName>(
    `select b.*, u.display_name as blocked_display_name from user_block b join app_user u on u.id = b.blocked_user_id
      where b.blocker_user_id = $1 order by b.created_at, b.id`,
    [userId],
  );
  return rows.map(toResponse);
}
