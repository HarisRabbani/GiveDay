import { defineConfig } from 'vitest/config';

/**
 * Integration tests run against real PostgreSQL 16 - the production database, whose
 * partial indexes, full-text indexes and row locking an in-memory substitute would not
 * reproduce. The global setup creates a throwaway database and migrates it from empty;
 * files run one at a time against it, as the original suite's test classes did.
 */
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/support/globalSetup.ts'],
    fileParallelism: false,
    pool: 'forks',
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
