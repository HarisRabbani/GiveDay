import { queryOne } from '../db/db.js';
import type { AppUserRow } from '../domain/rows.js';
import type { Principal } from '../http/session.js';
import { platformRolesOf } from '../service/currentUserService.js';
import { encodePassword, passwordMatches } from './passwordEncoder.js';

/**
 * Email and password sign-in.
 *
 * An unknown account, a wrong password and an account that is not ACTIVE are all reported
 * the same way (undefined), so the login endpoint cannot be used to enumerate registered
 * addresses. An unknown address still pays for one password comparison, so response time
 * does not give the game away either.
 */

let timingProtectionHash: Promise<string> | undefined;

export async function authenticate(email: string, password: string): Promise<Principal | undefined> {
  const user = await queryOne<AppUserRow>('select * from app_user where lower(email) = lower($1)', [email]);
  if (!user) {
    timingProtectionHash ??= encodePassword('userNotFoundPassword');
    await passwordMatches(password, await timingProtectionHash);
    return undefined;
  }
  if (user.status !== 'ACTIVE') {
    // Locked or disabled: refused before the password is even considered.
    return undefined;
  }
  if (!(await passwordMatches(password, user.passwordHash))) {
    return undefined;
  }
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    roles: await platformRolesOf(user.id),
    emailVerified: user.emailVerified,
  };
}
