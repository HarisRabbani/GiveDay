import { config } from '../config.js';
import { getLogger } from '../support/log.js';

const log = getLogger('DemoDataGuard');

/** Profiles treated as production for this check. */
const PRODUCTION_PROFILES = ['prod', 'production'];

/**
 * Decides whether demo data may be created, and refuses loudly when it may not.
 *
 * Demo data is disabled by default. If it is requested while a production profile is
 * active, startup fails unless an operator has also set ALLOW_DUMMY_DATA_IN_PRODUCTION=true.
 * Failing startup is deliberate: silently ignoring the request would leave an operator
 * believing seeding had happened, and silently proceeding would write fake organisations
 * into a real database.
 *
 * @returns true when the seed should run.
 * @throws when demo data was requested in production without the explicit override.
 */
export function shouldSeed(): boolean {
  const settings = config();
  if (!settings.demoData.enabled) {
    return false;
  }
  if (isProductionProfileActive(settings.profiles) && !settings.demoData.allowInProduction) {
    throw new Error(
      'Demo data was requested but a production profile is active.\n' +
        'Refusing to write demo data into a production database.\n' +
        'If this really is intended, set ALLOW_DUMMY_DATA_IN_PRODUCTION=true.',
    );
  }
  warnLoudly(settings.demoData.allowInProduction);
  return true;
}

export function isProductionProfileActive(profiles: string[]): boolean {
  return profiles.some((profile) => PRODUCTION_PROFILES.includes(profile.toLowerCase()));
}

function warnLoudly(allowInProduction: boolean): void {
  log.warn('***************************************************************');
  log.warn('*  DEMO DATA MODE IS ENABLED                                  *');
  log.warn('*                                                             *');
  log.warn('*  This database will be populated with fictional             *');
  log.warn('*  organisations, users and bookings, and with demo accounts  *');
  log.warn('*  whose passwords are published in the README.               *');
  log.warn('*                                                             *');
  log.warn('*  NEVER enable this on a production deployment.              *');
  log.warn('***************************************************************');
  if (allowInProduction) {
    log.warn('ALLOW_DUMMY_DATA_IN_PRODUCTION is set. The production safety check is disabled.');
  }
}
