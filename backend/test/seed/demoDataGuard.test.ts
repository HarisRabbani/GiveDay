import { describe, expect, it } from 'vitest';
import { setConfig } from '../../src/config.js';
import { shouldSeed } from '../../src/seed/demoDataGuard.js';
import { setLogLevel } from '../../src/support/log.js';
import { testConfig } from '../support/testApp.js';

/**
 * The production safety check around demo data. Refusing loudly matters: silently
 * skipping would leave an operator believing the seed ran, and silently proceeding would
 * write fictional organisations into a real database.
 */
function guard(enabled: boolean, allowInProduction: boolean, ...profiles: string[]): () => boolean {
  setLogLevel('ERROR');
  setConfig(
    testConfig({
      CREATE_WITH_DUMMY_DATA: String(enabled),
      ALLOW_DUMMY_DATA_IN_PRODUCTION: String(allowInProduction),
      APP_PROFILES: profiles.join(','),
    }),
  );
  return shouldSeed;
}

describe('demo data guard', () => {
  it('is off by default', () => {
    expect(guard(false, false)()).toBe(false);
    expect(guard(false, false, 'prod')()).toBe(false);
  });

  it('runs in a non-production profile when enabled', () => {
    expect(guard(true, false)()).toBe(true);
    expect(guard(true, false, 'dev')()).toBe(true);
  });

  it('fails startup in production rather than seeding or silently skipping', () => {
    expect(guard(true, false, 'prod')).toThrow(/ALLOW_DUMMY_DATA_IN_PRODUCTION/);
    expect(guard(true, false, 'production')).toThrow();
  });

  it('lets the explicit override permit production seeding, and nothing else', () => {
    expect(guard(true, true, 'prod')()).toBe(true);
    // The override alone must not turn demo data on.
    expect(guard(false, true, 'prod')()).toBe(false);
  });
});
