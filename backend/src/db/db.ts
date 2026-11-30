import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import type { GiveDayConfig } from '../config.js';
import { OptimisticLockError } from '../support/apiException.js';
import { getLogger } from '../support/log.js';
import { now } from '../support/clock.js';

const log = getLogger('Database');

// date and time columns stay as ISO strings - the same text the API serialises.
pg.types.setTypeParser(1082, (value) => value);
pg.types.setTypeParser(1083, (value) => value);
// numeric (coordinates, ratings, money) and bigint (counts) as JavaScript numbers.
pg.types.setTypeParser(1700, (value) => (value === null ? null : Number.parseFloat(value)));
pg.types.setTypeParser(20, (value) => (value === null ? null : Number.parseInt(value, 10)));

export type Row = Record<string, any>;

interface TransactionContext {
  client: pg.PoolClient;
}

const transactionContext = new AsyncLocalStorage<TransactionContext>();

let pool: pg.Pool | undefined;

export function createPool(config: GiveDayConfig): pg.Pool {
  return new pg.Pool({
    host: config.db.host,
    port: config.db.port,
    database: config.db.name,
    user: config.db.user,
    password: config.db.password,
    max: config.db.poolSize,
    connectionTimeoutMillis: 10_000,
  });
}

export function setPool(next: pg.Pool): void {
  pool = next;
}

export function getPool(): pg.Pool {
  if (!pool) {
    throw new Error('The database pool has not been initialised');
  }
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    const closing = pool;
    pool = undefined;
    await closing.end();
  }
}

/**
 * Waits for PostgreSQL to accept connections. The application container may start before
 * the database finishes booting, so this retries for the configured time rather than
 * failing on the first attempt.
 */
export async function awaitDatabase(timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await getPool().query('select 1');
      return;
    } catch (error) {
      if (Date.now() >= deadline) {
        throw error;
      }
      log.info('Waiting for the database: {}', (error as Error).message);
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
}

function camel(column: string): string {
  return column.replace(/_([a-z0-9])/g, (_, char: string) => char.toUpperCase());
}

function toCamelRow(row: Row): Row {
  const result: Row = {};
  for (const [key, value] of Object.entries(row)) {
    result[camel(key)] = value;
  }
  return result;
}

function executor(): pg.Pool | pg.PoolClient {
  return transactionContext.getStore()?.client ?? getPool();
}

/** Runs a query in the current transaction, if any, returning camel-cased rows. */
export async function query<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  const result = await executor().query(sql, params as any[]);
  return result.rows.map((row) => toCamelRow(row) as T);
}

export async function queryOne<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  const rows = await query<T>(sql, params);
  return rows[0];
}

/** Executes a statement and returns the number of rows it affected. */
export async function execute(sql: string, params: unknown[] = []): Promise<number> {
  const result = await executor().query(sql, params as any[]);
  return result.rowCount ?? 0;
}

/** A single numeric value, such as a count. */
export async function scalar(sql: string, params: unknown[] = []): Promise<number> {
  const result = await executor().query(sql, params as any[]);
  const row = result.rows[0];
  if (!row) {
    return 0;
  }
  const value = Object.values(row)[0];
  return value === null || value === undefined ? 0 : Number(value);
}

export async function exists(sql: string, params: unknown[] = []): Promise<boolean> {
  const result = await executor().query(`select exists(${sql}) as present`, params as any[]);
  return result.rows[0]?.present === true;
}

export function inTransaction(): boolean {
  return transactionContext.getStore() !== undefined;
}

/**
 * Runs `work` in a transaction. A call made inside an existing transaction joins it, as
 * Spring's default REQUIRED propagation did, so a service method can call another without
 * splitting one unit of work in two. Any thrown error rolls the whole transaction back.
 */
export async function transaction<T>(work: () => Promise<T>): Promise<T> {
  if (transactionContext.getStore()) {
    return work();
  }
  const client = await getPool().connect();
  try {
    await client.query('begin');
    const result = await transactionContext.run({ client }, work);
    await client.query('commit');
    return result;
  } catch (error) {
    try {
      await client.query('rollback');
    } catch (rollbackError) {
      log.warn('Rollback failed: {}', (rollbackError as Error).message);
    }
    throw error;
  } finally {
    client.release();
  }
}

/** Runs `work` on a dedicated connection outside any surrounding transaction. */
export async function withoutTransaction<T>(work: () => Promise<T>): Promise<T> {
  return transactionContext.exit(work);
}

// ------------------------------------------------------------------ entity persistence

interface TableShape {
  columns: string[];
  primaryKey: string[];
  versioned: boolean;
  hasCreatedAt: boolean;
  hasUpdatedAt: boolean;
}

let tables: Map<string, TableShape> | undefined;

/**
 * Reads every table's columns and primary key from the migrated schema, so inserts and
 * updates are always written against the real column list - the schema stays the single
 * source of truth, as it was when Hibernate validated against it.
 */
export async function loadSchema(): Promise<void> {
  const columns = await getPool().query<{ table_name: string; column_name: string }>(
    `select table_name, column_name from information_schema.columns
      where table_schema = current_schema() order by table_name, ordinal_position`,
  );
  const keys = await getPool().query<{ table_name: string; column_name: string }>(
    `select tc.table_name, kcu.column_name
       from information_schema.table_constraints tc
       join information_schema.key_column_usage kcu
         on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
      where tc.constraint_type = 'PRIMARY KEY' and tc.table_schema = current_schema()
      order by kcu.ordinal_position`,
  );
  const shapes = new Map<string, TableShape>();
  for (const { table_name, column_name } of columns.rows) {
    let shape = shapes.get(table_name);
    if (!shape) {
      shape = { columns: [], primaryKey: [], versioned: false, hasCreatedAt: false, hasUpdatedAt: false };
      shapes.set(table_name, shape);
    }
    shape.columns.push(column_name);
    shape.versioned ||= column_name === 'version';
    shape.hasCreatedAt ||= column_name === 'created_at';
    shape.hasUpdatedAt ||= column_name === 'updated_at';
  }
  for (const { table_name, column_name } of keys.rows) {
    shapes.get(table_name)?.primaryKey.push(column_name);
  }
  tables = shapes;
}

function shapeOf(table: string): TableShape {
  const shape = tables?.get(table);
  if (!shape) {
    throw new Error(`Unknown table ${table}; was loadSchema() called?`);
  }
  return shape;
}

/**
 * Inserts a row. A missing uuid `id` is generated, `created_at`/`updated_at` are stamped
 * with the application clock when not supplied, and properties the row does not carry are
 * left to their column defaults. Returns the row as stored.
 */
export async function insert<T extends Row>(table: string, row: T): Promise<T> {
  const shape = shapeOf(table);
  const values: Row = { ...row };
  if (shape.primaryKey.length === 1 && shape.primaryKey[0] === 'id' && values.id == null) {
    values.id = randomUUID();
  }
  const stamp = now();
  if (shape.hasCreatedAt && values.createdAt == null) {
    values.createdAt = stamp;
  }
  if (shape.hasUpdatedAt && values.updatedAt == null) {
    values.updatedAt = stamp;
  }
  const columns = shape.columns.filter((column) => values[camel(column)] !== undefined);
  const sql = `insert into ${table} (${columns.join(', ')}) values (${columns
    .map((_, index) => `$${index + 1}`)
    .join(', ')}) returning *`;
  const result = await executor().query(sql, columns.map((column) => values[camel(column)]));
  return toCamelRow(result.rows[0]) as T;
}

/**
 * Writes every column of an existing row, as Hibernate did for a dirty entity. Versioned
 * tables are updated only while the stored version still matches the one the row was read
 * with; otherwise someone else changed it first and an OptimisticLockError is raised.
 * `updated_at` is stamped with the application clock.
 */
export async function update<T extends Row>(table: string, row: T): Promise<T> {
  const shape = shapeOf(table);
  const values: Row = { ...row };
  if (shape.hasUpdatedAt) {
    values.updatedAt = now();
  }
  const keyColumns = shape.primaryKey;
  const settable = shape.columns.filter(
    (column) =>
      !keyColumns.includes(column) &&
      column !== 'version' &&
      column !== 'created_at' &&
      values[camel(column)] !== undefined,
  );
  const params: unknown[] = settable.map((column) => values[camel(column)]);
  const assignments = settable.map((column, index) => `${column} = $${index + 1}`);
  if (shape.versioned) {
    assignments.push('version = version + 1');
  }
  const conditions = keyColumns.map((column) => {
    params.push(values[camel(column)]);
    return `${column} = $${params.length}`;
  });
  if (shape.versioned) {
    params.push(values.version ?? 0);
    conditions.push(`version = $${params.length}`);
  }
  const sql = `update ${table} set ${assignments.join(', ')} where ${conditions.join(' and ')} returning *`;
  const result = await executor().query(sql, params as any[]);
  if (result.rowCount === 0) {
    throw new OptimisticLockError(table);
  }
  return toCamelRow(result.rows[0]) as T;
}

function keyColumn(table: string): string {
  const key = shapeOf(table).primaryKey;
  if (key.length !== 1) {
    throw new Error(`Table ${table} does not have a single-column primary key`);
  }
  return key[0];
}

/** Deletes a row by its primary key. */
export async function remove(table: string, id: string): Promise<number> {
  return execute(`delete from ${table} where ${keyColumn(table)} = $1`, [id]);
}

/** Loads one row by its primary key. */
export async function findById<T extends Row>(table: string, id: string): Promise<T | undefined> {
  return queryOne<T>(`select * from ${table} where ${keyColumn(table)} = $1`, [id]);
}

/** True when the PostgreSQL error is a unique-constraint violation, optionally a named one. */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  const pgError = error as { code?: string; constraint?: string };
  return pgError?.code === '23505' && (constraint === undefined || pgError.constraint === constraint);
}

/** True for any constraint violation PostgreSQL reports (unique, check, foreign key, not null). */
export function isIntegrityViolation(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  return typeof code === 'string' && code.startsWith('23');
}
