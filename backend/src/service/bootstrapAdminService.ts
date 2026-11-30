import { config, isBootstrapAdminConfigured } from '../config.js';
import { exists, insert, query, queryOne, transaction } from '../db/db.js';
import type { AppUserRow } from '../domain/rows.js';
import { encodePassword } from '../security/passwordEncoder.js';
import { getLogger } from '../support/log.js';
import { isValidPassword, PASSWORD_MIN_LENGTH } from './passwordPolicy.js';

const log = getLogger('BootstrapAdminService');

/**
 * Creates the first platform administrator from configuration.
 *
 * Runs only when BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD are both set AND no
 * platform administrator exists yet. It never recreates or overwrites the account on a
 * later startup, and the password is never logged.
 *
 * @returns true when an administrator was created (or promoted) by this call.
 */
export async function createIfNeeded(): Promise<boolean> {
  return transaction(async () => {
    const settings = config();
    if (!isBootstrapAdminConfigured(settings)) {
      return false;
    }
    if (await exists(`select 1 from user_platform_role where role = 'PLATFORM_ADMIN'`)) {
      log.debug('A platform administrator already exists; skipping bootstrap.');
      return false;
    }
    if (!isValidPassword(settings.bootstrapAdmin.password)) {
      log.error(
        'BOOTSTRAP_ADMIN_PASSWORD is shorter than the {} character minimum. No administrator was created.',
        PASSWORD_MIN_LENGTH,
      );
      return false;
    }
    const email = settings.bootstrapAdmin.email.trim();
    const existing = await queryOne<AppUserRow>('select * from app_user where lower(email) = lower($1)', [email]);
    if (existing) {
      // The account exists but is not yet an administrator: promote it rather than failing,
      // and leave its password alone.
      await query(`insert into user_platform_role (user_id, role) values ($1, 'PLATFORM_ADMIN') on conflict do nothing`, [
        existing.id,
      ]);
      log.info('Granted the platform administrator role to the existing account {}', email);
      return true;
    }
    const admin = await insert<AppUserRow>('app_user', {
      email,
      displayName: 'Platform Administrator',
      passwordHash: await encodePassword(settings.bootstrapAdmin.password),
      status: 'ACTIVE',
      // Bootstrapped from trusted configuration, so no verification email is needed.
      emailVerified: true,
    } as AppUserRow);
    await query(`insert into user_platform_role (user_id, role) values ($1, 'PLATFORM_ADMIN')`, [admin.id]);
    await insert('user_notification_preference', { userId: admin.id });
    // Every account is offered the profile screen, so every account gets a profile row.
    await insert('volunteer_profile', { userId: admin.id });
    log.info('Created the first platform administrator: {}', email);
    return true;
  });
}
