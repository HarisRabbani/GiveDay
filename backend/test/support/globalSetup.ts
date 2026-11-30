import { randomUUID } from 'node:crypto';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { migrate } from '../../src/db/migrate.js';
import { MIGRATIONS_DIR } from '../../src/support/paths.js';

/**
 * Creates a uniquely named, empty database for this run on the server named by
 * GIVEDAY_TEST_DB_URL (an administrative database such as `postgres`), migrates it from
 * nothing, and drops it afterwards - so every run still starts from an empty schema.
 *
 * Defaults to the PostgreSQL the Compose file and the README's test instructions start.
 */
const DEFAULT_URL = 'postgres://giveday:giveday@localhost:5432/postgres';

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const adminUrl = process.env.GIVEDAY_TEST_DB_URL ?? DEFAULT_URL;
  const databaseName = `giveday_test_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  try {
    await admin.connect();
  } catch (error) {
    throw new Error(
      `Unable to reach PostgreSQL at ${adminUrl}. Start one (see README "Tests") or set GIVEDAY_TEST_DB_URL. ` +
        (error as Error).message,
    );
  }
  // The name is generated here, never supplied by a caller, so quoting is sufficient.
  await admin.query(`create database "${databaseName}"`);
  await admin.end();

  const url = new URL(adminUrl);
  url.pathname = `/${databaseName}`;
  project.provide('databaseUrl', url.toString());

  const pool = new pg.Pool({ connectionString: url.toString(), max: 2 });
  await migrate(pool, MIGRATIONS_DIR);
  await pool.end();

  return async () => {
    const cleanup = new pg.Client({ connectionString: adminUrl });
    try {
      await cleanup.connect();
      await cleanup.query(`drop database if exists "${databaseName}" with (force)`);
    } catch (error) {
      // A leftover test database is untidy but harmless; never fail a run over it.
      process.stderr.write(`Could not drop test database ${databaseName}: ${(error as Error).message}\n`);
    } finally {
      await cleanup.end().catch(() => undefined);
    }
  };
}

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}
