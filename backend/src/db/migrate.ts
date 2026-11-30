import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import type pg from 'pg';
import { getLogger } from '../support/log.js';

const log = getLogger('Migrations');

/**
 * Applies the versioned SQL migrations in `db/migration`, in the same way Flyway did.
 *
 * The history is kept in Flyway's own `flyway_schema_history` table, with Flyway's
 * checksum algorithm, so a database first migrated by the original Spring Boot
 * application carries straight on: applied migrations are validated rather than re-run,
 * and only new ones execute. Committed migrations are immutable - an edited one fails
 * validation, exactly as before.
 */

const HISTORY_TABLE = 'flyway_schema_history';
const FILE_PATTERN = /^V(\d+(?:[._]\d+)*)__(.+)\.sql$/;
/** Arbitrary but fixed: serialises concurrent application instances starting together. */
const ADVISORY_LOCK_KEY = 7_315_020_240;

export interface Migration {
  version: string;
  description: string;
  script: string;
  checksum: number;
  sql: string;
}

/**
 * Flyway's checksum: CRC32 over each line's UTF-8 bytes with line terminators removed
 * (and a leading byte-order mark dropped), reported as a signed 32-bit integer.
 */
export function flywayChecksum(content: string): number {
  const text = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
  const lines = text.split(/\r\n|\r|\n/);
  // BufferedReader.readLine() yields no final empty line for a trailing terminator.
  if (lines.length > 0 && lines[lines.length - 1] === '' && /[\r\n]$/.test(text)) {
    lines.pop();
  }
  let crc = 0;
  for (const line of lines) {
    crc = crc32(Buffer.from(line, 'utf8'), crc);
  }
  return crc | 0;
}

function compareVersions(a: string, b: string): number {
  const left = a.split(/[._]/).map(Number);
  const right = b.split(/[._]/).map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }
  return 0;
}

export function loadMigrations(directory: string): Migration[] {
  const migrations: Migration[] = [];
  for (const file of readdirSync(directory)) {
    const match = FILE_PATTERN.exec(file);
    if (!match) {
      continue;
    }
    const sql = readFileSync(join(directory, file), 'utf8');
    migrations.push({
      version: match[1].replace(/_/g, '.'),
      description: match[2].replace(/_/g, ' '),
      script: file,
      checksum: flywayChecksum(sql),
      sql,
    });
  }
  return migrations.sort((a, b) => compareVersions(a.version, b.version));
}

interface AppliedMigration {
  installed_rank: number;
  version: string | null;
  script: string;
  checksum: number | null;
  success: boolean;
}

export async function migrate(pool: pg.Pool, directory: string): Promise<number> {
  const migrations = loadMigrations(directory);
  const client = await pool.connect();
  try {
    await client.query('select pg_advisory_lock($1)', [ADVISORY_LOCK_KEY]);
    await ensureHistoryTable(client);
    const applied = (
      await client.query<AppliedMigration>(
        `select installed_rank, version, script, checksum, success from ${HISTORY_TABLE} order by installed_rank`,
      )
    ).rows;
    validate(migrations, applied);

    const appliedVersions = new Set(applied.map((row) => row.version));
    const pending = migrations.filter((migration) => !appliedVersions.has(migration.version));
    let rank = applied.reduce((highest, row) => Math.max(highest, row.installed_rank), 0);
    for (const migration of pending) {
      rank += 1;
      const started = Date.now();
      log.info('Migrating schema to version "{} - {}"', migration.version, migration.description);
      try {
        await client.query('begin');
        await client.query(migration.sql);
        await client.query(
          `insert into ${HISTORY_TABLE}
             (installed_rank, version, description, type, script, checksum, installed_by, execution_time, success)
           values ($1, $2, $3, 'SQL', $4, $5, current_user, $6, true)`,
          [rank, migration.version, migration.description, migration.script, migration.checksum, Date.now() - started],
        );
        await client.query('commit');
      } catch (error) {
        await client.query('rollback');
        throw new Error(`Migration ${migration.script} failed: ${(error as Error).message}`);
      }
    }
    if (pending.length === 0) {
      log.info('Schema is up to date. No migration necessary.');
    } else {
      log.info('Successfully applied {} migration(s)', pending.length);
    }
    return pending.length;
  } finally {
    await client.query('select pg_advisory_unlock($1)', [ADVISORY_LOCK_KEY]).catch(() => undefined);
    client.release();
  }
}

async function ensureHistoryTable(client: pg.PoolClient): Promise<void> {
  const present = await client.query(`select to_regclass($1) as name`, [HISTORY_TABLE]);
  if (present.rows[0].name !== null) {
    return;
  }
  // Same refusal as Flyway with baseline-on-migrate off: never migrate over a schema
  // that already holds tables nobody recorded creating.
  const existing = await client.query(
    `select count(*)::int as count from information_schema.tables where table_schema = current_schema()`,
  );
  if (existing.rows[0].count > 0) {
    throw new Error(
      'Found a non-empty schema without a schema history table. Use an empty database for GiveDay.',
    );
  }
  await client.query(`
    create table ${HISTORY_TABLE} (
      installed_rank integer      not null,
      version        varchar(50),
      description    varchar(200) not null,
      type           varchar(20)  not null,
      script         varchar(1000) not null,
      checksum       integer,
      installed_by   varchar(100) not null,
      installed_on   timestamp    not null default now(),
      execution_time integer      not null,
      success        boolean      not null,
      constraint ${HISTORY_TABLE}_pk primary key (installed_rank)
    )`);
  await client.query(`create index ${HISTORY_TABLE}_s_idx on ${HISTORY_TABLE} (success)`);
}

function validate(migrations: Migration[], applied: AppliedMigration[]): void {
  const byVersion = new Map(migrations.map((migration) => [migration.version, migration]));
  const versioned = applied.filter((row) => row.version !== null);
  for (const row of versioned) {
    if (!row.success) {
      throw new Error(`Validate failed: detected failed migration to version ${row.version} (${row.script})`);
    }
    const local = byVersion.get(row.version!);
    if (!local) {
      throw new Error(`Validate failed: detected applied migration not resolved locally: ${row.version}`);
    }
    if (row.checksum !== null && row.checksum !== local.checksum) {
      throw new Error(
        `Validate failed: migration checksum mismatch for migration version ${row.version} ` +
          `(applied ${row.checksum}, resolved locally ${local.checksum}). Committed migrations are immutable.`,
      );
    }
  }
  const latest = versioned.reduce<string | null>(
    (highest, row) => (highest === null || compareVersions(row.version!, highest) > 0 ? row.version : highest),
    null,
  );
  if (latest !== null) {
    const appliedVersions = new Set(versioned.map((row) => row.version));
    for (const migration of migrations) {
      if (!appliedVersions.has(migration.version) && compareVersions(migration.version, latest) < 0) {
        throw new Error(
          `Validate failed: detected resolved migration not applied to database: ${migration.version}`,
        );
      }
    }
  }
}
