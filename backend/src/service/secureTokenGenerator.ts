import { createHash, randomBytes } from 'node:crypto';

/**
 * The random tokens used for email verification and password reset links.
 *
 * Only the SHA-256 hash of a token is ever persisted, so a database leak does not hand out
 * working tokens. The raw token exists only in the URL sent to the user and in memory for
 * the duration of the request that issues or redeems it.
 */

/** A random, URL-safe token with 256 bits of entropy. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/** The value stored in `token_hash`. Deterministic, so it doubles as a lookup key. */
export function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('base64');
}
