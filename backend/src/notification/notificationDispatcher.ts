import { config } from '../config.js';
import { findById, insert, queryOne } from '../db/db.js';
import { getLogger } from '../support/log.js';
import { emailSender, type EmailModel } from './emailSender.js';
import { emailCategoryOf, type NotificationType } from './notificationType.js';

const log = getLogger('NotificationDispatcher');

/** Describes one notification to raise. */
export interface NotificationRequest {
  recipientUserId: string;
  type: NotificationType;
  title: string;
  body: string | null;
  linkPath: string | null;
  entityType: string | null;
  entityId: string | null;
}

/**
 * The single entry point other services use to tell a user something happened.
 *
 * The in-app notification is the source of truth and is written in the caller's
 * transaction. The matching email is best-effort and sent once the row is written; a mail
 * failure is logged, never propagated.
 */
export async function dispatch(request: NotificationRequest): Promise<void> {
  const user = await findById<UserRow>('app_user', request.recipientUserId);
  if (!user) {
    log.warn('Skipping notification for an unknown user');
    return;
  }
  await insert('notification', {
    userId: user.id,
    type: request.type,
    title: request.title,
    body: request.body,
    linkUrl: request.linkPath,
    entityType: request.entityType,
    entityId: request.entityId,
  });
  if (await shouldEmail(user, request.type)) {
    await sendNotificationEmail(user, request);
  }
}

/** Notifies several users about the same thing. */
export async function dispatchAll(
  recipientUserIds: string[],
  request: Omit<NotificationRequest, 'recipientUserId'>,
): Promise<void> {
  for (const recipientUserId of recipientUserIds) {
    await dispatch({ ...request, recipientUserId });
  }
}

/**
 * Sends a templated email without creating an in-app notification. Used for account flows
 * such as email verification and password reset, which are not "notifications" the user
 * manages in their inbox.
 */
export async function sendTransactionalEmail(toAddress: string, subject: string, model: EmailModel): Promise<void> {
  await emailSender.send(toAddress, subject, model);
}

interface UserRow {
  id: string;
  email: string | null;
  anonymisedAt: Date | null;
}

/**
 * An anonymised or disabled account is never emailed, the master switch wins, and the
 * per-category flag decides the rest.
 */
async function shouldEmail(user: UserRow, type: NotificationType): Promise<boolean> {
  if (user.anonymisedAt !== null || user.email === null || user.email.endsWith('@deleted.invalid')) {
    return false;
  }
  const preference = await queryOne<Record<string, boolean>>(
    'select * from user_notification_preference where user_id = $1',
    [user.id],
  );
  if (!preference) {
    // No stored preferences yet: default to sending, matching the column defaults.
    return true;
  }
  if (!preference.emailEnabled) {
    return false;
  }
  switch (emailCategoryOf(type)) {
    case 'BOOKINGS':
      return preference.emailBookings;
    case 'MESSAGES':
      return preference.emailMessages;
    case 'INVITATIONS':
      return preference.emailInvitations;
    case 'SAVED_SEARCHES':
      return preference.emailSavedSearches;
    case 'REMINDERS':
      return preference.emailReminders;
    case 'MODERATION':
      return preference.emailModeration;
    case 'REVIEWS':
      return preference.emailReviews;
  }
}

async function sendNotificationEmail(user: UserRow, request: NotificationRequest): Promise<void> {
  const model: EmailModel = {
    heading: request.title,
    paragraphs: request.body === null || request.body.trim() === '' ? [] : [request.body],
  };
  if (request.linkPath !== null && request.linkPath.trim() !== '') {
    model.actionUrl = absoluteUrl(request.linkPath);
    model.actionLabel = 'View in GiveDay';
  }
  await emailSender.send(user.email, request.title, model);
}

/** An app path made absolute against the configured public URL. */
export function absoluteUrl(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const base = config().appUrl;
  const trimmedBase = base.endsWith('/') ? base.slice(0, -1) : base;
  const trimmedPath = path.startsWith('/') ? path : '/' + path;
  return trimmedBase + trimmedPath;
}
