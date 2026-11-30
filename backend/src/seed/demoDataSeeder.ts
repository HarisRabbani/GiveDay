import { config } from '../config.js';
import { queryOne } from '../db/db.js';
import { getLogger } from '../support/log.js';
import { generateDemoData } from './demoDataGenerator.js';
import { shouldSeed } from './demoDataGuard.js';

const log = getLogger('DemoDataSeeder');

/**
 * Runs demo data creation at startup, once the schema is migrated, and after the bootstrap
 * administrator so the demo admin and a configured bootstrap admin do not race.
 */
export async function seedDemoDataIfRequested(): Promise<void> {
  // Throws if demo data was requested under a production profile without the explicit
  // override, which fails startup rather than seeding or silently skipping.
  if (!shouldSeed()) {
    return;
  }
  const { seedId, seedVersion } = config().demoData;
  // The marker records both the seed's identity and its version, so a re-run can tell
  // "this exact dataset is already here" from "a different version of it is".
  const applied = await queryOne<{ seedVersion: string }>('select seed_version from app_seed_run where seed_id = $1', [
    seedId,
  ]);
  if (applied) {
    if (applied.seedVersion === seedVersion) {
      log.info("Demo data seed '{}' version {} has already been applied; nothing to do.", seedId, seedVersion);
    } else {
      // Deliberately not re-seeded: the generator adds records rather than replacing them,
      // so running a second version over the first would duplicate every organisation,
      // opportunity and booking.
      log.warn(
        "Demo data seed '{}' version {} is already applied, but version {} was requested. Refusing to seed over " +
          'an existing dataset, which would duplicate it. Start from an empty database to apply the newer version.',
        seedId,
        applied.seedVersion,
        seedVersion,
      );
    }
    return;
  }
  await generateDemoData();
}
