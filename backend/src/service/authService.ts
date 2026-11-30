import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { findById, insert, query, queryOne, transaction, update } from '../db/db.js';
import type { AppUserRow, TokenRow } from '../domain/rows.js';
import type { EmailModel } from '../notification/emailSender.js';
import { sendTransactionalEmail } from '../notification/notificationDispatcher.js';
import { encodePassword, passwordMatches } from '../security/passwordEncoder.js';
import { ApiException } from '../support/apiException.js';
import { now } from '../support/clock.js';
import { getLogger } from '../support/log.js';
import { isValidPassword, PASSWORD_MIN_LENGTH } from './passwordPolicy.js';
import { generateToken, hashToken } from './secureTokenGenerator.js';

const log = getLogger('AuthService');

/**
 * Registration, email verification and password recovery.
 *
 * Every flow here is written so that an attacker cannot learn whether an email address
 * has an account: the responses are identical for known and unknown addresses, and the
 * difference is only in which email (if any) is actually sent.
 */

export interface RegisterRequest {
  email: string | null;
  password: string | null;
  displayName: string | null;
  telephone: string | null;
}

export interface RegisterResponse {
  id: string;
  email: string;
  displayName: string;
}

function tooWeak(): ApiException {
  return ApiException.badRequest(
    'password.too_weak',
    `Your password must be at least ${PASSWORD_MIN_LENGTH} characters`,
  );
}

async function findByEmail(email: string): Promise<AppUserRow | undefined> {
  return queryOne<AppUserRow>('select * from app_user where lower(email) = lower($1)', [email]);
}

/**
 * Registers a volunteer account.
 *
 * When the address is already registered no second account is created and no error is
 * returned; the existing owner is emailed instead. The caller cannot tell the two cases
 * apart, which is what stops this endpoint being used to enumerate accounts.
 */
export async function register(request: RegisterRequest): Promise<RegisterResponse> {
  return transaction(async () => {
    const email = request.email!;
    const displayName = request.displayName!;
    if (!isValidPassword(request.password)) {
      throw tooWeak();
    }
    const existing = await findByEmail(email);
    if (existing) {
      await sendAlreadyRegisteredEmail(existing);
      // Same shape as a real registration, with an opaque id.
      return { id: randomUUID(), email, displayName };
    }
    const user = await insert<AppUserRow>('app_user', {
      email: email.trim(),
      displayName: displayName.trim(),
      telephone: blankToNull(request.telephone),
      passwordHash: await encodePassword(request.password!),
      status: 'ACTIVE',
      emailVerified: false,
    } as AppUserRow);
    await query(`insert into user_platform_role (user_id, role) values ($1, 'VOLUNTEER')`, [user.id]);
    await insert('volunteer_profile', { userId: user.id });
    await insert('user_notification_preference', { userId: user.id });
    await issueVerificationEmail(user);
    return { id: user.id, email: user.email, displayName: user.displayName };
  });
}

/** Creates a verification token and emails the link. Safe to call repeatedly. */
export async function issueVerificationEmail(user: AppUserRow): Promise<void> {
  const rawToken = generateToken();
  await insert('email_verification_token', {
    userId: user.id,
    tokenHash: hashToken(rawToken),
    expiresAt: new Date(now().getTime() + config().tokens.emailVerificationTtlMs),
  });
  await sendTransactionalEmail(user.email, 'Confirm your GiveDay email address', {
    heading: 'Confirm your email address',
    paragraphs: [
      'Welcome to GiveDay. Please confirm your email address so you can ' +
        'request bookings and receive updates about them.',
    ],
    actionUrl: absoluteUrl(`/verify-email?token=${rawToken}`),
    actionLabel: 'Confirm email address',
  });
}

async function redeem(table: 'email_verification_token' | 'password_reset_token', rawToken: string): Promise<TokenRow> {
  const token = await queryOne<TokenRow>(`select * from ${table} where token_hash = $1 for update`, [
    hashToken(rawToken),
  ]);
  if (!token) {
    throw ApiException.badRequest('token.invalid', 'That link is not valid. Request a new one.');
  }
  if (token.usedAt !== null) {
    throw ApiException.badRequest('token.used', 'That link has already been used.');
  }
  if (token.expiresAt.getTime() < now().getTime()) {
    throw ApiException.badRequest('token.expired', 'That link has expired. Request a new one.');
  }
  await query(`update ${table} set used_at = $2 where id = $1`, [token.id, now()]);
  return token;
}

/** Redeems a verification token. One use only, and only before it expires. */
export async function verifyEmail(rawToken: string): Promise<void> {
  await transaction(async () => {
    const token = await redeem('email_verification_token', rawToken);
    const user = await findById<AppUserRow>('app_user', token.userId);
    if (user) {
      user.emailVerified = true;
      await update('app_user', user);
    }
  });
}

/**
 * Sends a fresh verification email if the address belongs to an unverified, active
 * account. Always completes silently so the caller learns nothing about the address.
 */
export async function resendVerification(email: string): Promise<void> {
  await transaction(async () => {
    const user = await findByEmail(email);
    if (user && !user.emailVerified && user.status === 'ACTIVE') {
      await issueVerificationEmail(user);
    }
  });
}

/**
 * Starts password recovery. Always completes silently: the response is identical whether
 * or not the address is registered.
 */
export async function forgotPassword(email: string): Promise<void> {
  await transaction(async () => {
    const user = await findByEmail(email);
    if (!user || user.status === 'DISABLED' || user.anonymisedAt !== null) {
      return;
    }
    const rawToken = generateToken();
    const ttlMs = config().tokens.passwordResetTtlMs;
    await insert('password_reset_token', {
      userId: user.id,
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(now().getTime() + ttlMs),
    });
    await sendTransactionalEmail(user.email, 'Reset your GiveDay password', {
      heading: 'Reset your password',
      paragraphs: [
        'Somebody asked to reset the password for your GiveDay account. ' +
          'If that was not you, you can ignore this email and nothing will change.',
        `This link can only be used once, and expires in ${Math.floor(ttlMs / 3_600_000)} hours.`,
      ],
      actionUrl: absoluteUrl(`/reset-password?token=${rawToken}`),
      actionLabel: 'Reset password',
    });
  });
}

/** Redeems a reset token and sets the new password. One use only. */
export async function resetPassword(rawToken: string, newPassword: string): Promise<void> {
  await transaction(async () => {
    if (!isValidPassword(newPassword)) {
      throw tooWeak();
    }
    const token = await redeem('password_reset_token', rawToken);
    const user = await findById<AppUserRow>('app_user', token.userId);
    if (user) {
      user.passwordHash = await encodePassword(newPassword);
      await update('app_user', user);
      log.info('Password reset completed for user {}', user.id);
    }
  });
}

/** Changes the password of the signed-in user, after re-checking the current one. */
export async function changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
  await transaction(async () => {
    const user = await findById<AppUserRow>('app_user', userId);
    if (!user) {
      throw ApiException.notFound('Account');
    }
    if (!(await passwordMatches(currentPassword, user.passwordHash))) {
      throw ApiException.badRequest('password.incorrect', 'Your current password is not correct');
    }
    if (!isValidPassword(newPassword)) {
      throw tooWeak();
    }
    if (await passwordMatches(newPassword, user.passwordHash)) {
      throw ApiException.badRequest('password.unchanged', 'Your new password must be different from your current one');
    }
    user.passwordHash = await encodePassword(newPassword);
    await update('app_user', user);
    log.info('Password changed for user {}', user.id);
  });
}

export async function recordLogin(userId: string): Promise<void> {
  await transaction(async () => {
    const user = await findById<AppUserRow>('app_user', userId);
    if (user) {
      user.lastLoginAt = now();
      await update('app_user', user);
    }
  });
}

async function sendAlreadyRegisteredEmail(user: AppUserRow): Promise<void> {
  const model: EmailModel = {
    heading: 'You already have a GiveDay account',
    paragraphs: [
      'Somebody tried to register a GiveDay account with this email address, but you already have one.',
      'If that was you, sign in instead. If you have forgotten your password, you can reset it.',
    ],
    actionUrl: absoluteUrl('/signin'),
    actionLabel: 'Sign in',
  };
  await sendTransactionalEmail(user.email, 'You already have a GiveDay account', model);
}

function absoluteUrl(path: string): string {
  const base = config().appUrl;
  return (base.endsWith('/') ? base.slice(0, -1) : base) + path;
}

function blankToNull(value: string | null | undefined): string | null {
  return value === null || value === undefined || value.trim() === '' ? null : value.trim();
}
