import { findById, query, scalar, transaction } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type { NotificationRow } from '../domain/rows.js';
import { mapPage } from '../dto/page.js';
import type { Paging } from '../http/params.js';
import { ApiException } from '../support/apiException.js';
import { now } from '../support/clock.js';

/**
 * The read/write API over a user's own notifications. Creating one is the dispatcher's
 * job, not this module's; every operation here is scoped to the caller's own rows.
 */

function toResponse(notification: NotificationRow) {
  return {
    id: notification.id,
    type: notification.type,
    title: notification.title,
    body: notification.body,
    linkUrl: notification.linkUrl,
    entityType: notification.entityType,
    entityId: notification.entityId,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
  };
}

export async function list(userId: string, unreadOnly: boolean, paging: Paging) {
  const page = await pagedQuery<NotificationRow>(
    `select * from notification where user_id = $1 and ($2::boolean = false or read_at is null)`,
    [userId, unreadOnly],
    'created_at desc, id desc',
    paging,
  );
  return mapPage(page, toResponse);
}

export async function unreadCount(userId: string): Promise<number> {
  return scalar('select count(*) from notification where user_id = $1 and read_at is null', [userId]);
}

async function requireOwned(userId: string, notificationId: string): Promise<NotificationRow> {
  const notification = await findById<NotificationRow>('notification', notificationId);
  if (!notification) {
    throw ApiException.notFound('Notification');
  }
  if (notification.userId !== userId) {
    throw ApiException.forbidden('This is not your notification');
  }
  return notification;
}

export async function markRead(userId: string, notificationId: string): Promise<void> {
  await transaction(async () => {
    const notification = await requireOwned(userId, notificationId);
    if (notification.readAt === null) {
      await query('update notification set read_at = $2 where id = $1', [notification.id, now()]);
    }
  });
}

export async function markAllRead(userId: string): Promise<void> {
  await query('update notification set read_at = $2 where user_id = $1 and read_at is null', [userId, now()]);
}

export async function deleteNotification(userId: string, notificationId: string): Promise<void> {
  await transaction(async () => {
    const notification = await requireOwned(userId, notificationId);
    await query('delete from notification where id = $1', [notification.id]);
  });
}
