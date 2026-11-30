import { describe, expect, it } from 'vitest';
import { scalar } from '../src/db/db.js';
import { useTestApp } from './support/testApp.js';

/**
 * Proves the migrations build the schema the code expects. The global setup migrates an
 * empty database with the Flyway-compatible runner; the app then introspects that schema,
 * and every insert and update is checked against it.
 */
describe('schema', () => {
  useTestApp();

  it('records every migration as applied in flyway_schema_history', async () => {
    expect(await scalar('select count(*) from flyway_schema_history where success = false')).toBe(0);
    expect(await scalar('select count(*) from flyway_schema_history where success = true')).toBeGreaterThanOrEqual(3);
  });

  it('builds the tables the application maps', async () => {
    const tables = await scalar(
      `select count(*) from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`,
    );
    expect(tables).toBeGreaterThanOrEqual(35);
  });

  it('loads the reference data', async () => {
    expect(await scalar('select count(*) from activity_type')).toBe(19);
    expect(await scalar('select count(*) from cause_type')).toBe(15);
    expect(await scalar('select count(*) from physical_level')).toBe(3);
    expect(await scalar('select count(*) from report_reason')).toBe(8);
  });

  it('creates the search indexes', async () => {
    expect(await scalar(`select count(*) from pg_indexes where indexname = 'ix_opportunity_search_text'`)).toBe(1);
  });
});
