import type { Server } from 'node:http';
import { createApp } from './app.js';
import { config, loadConfig, setConfig } from './config.js';
import { awaitDatabase, closePool, createPool, getPool, loadSchema, setPool } from './db/db.js';
import { migrate } from './db/migrate.js';
import { getLogger, setLogLevel } from './support/log.js';
import { MIGRATIONS_DIR } from './support/paths.js';
import { startSchedulers, stopSchedulers } from './scheduling.js';
import { runStartupTasks } from './startup.js';

const log = getLogger('GiveDayApplication');

/**
 * Starts GiveDay: waits for PostgreSQL, applies migrations, runs the startup tasks
 * (bootstrap administrator, optional demo data), starts the scheduled jobs and serves the
 * API and the React application on one port.
 *
 * `--create-with-dummy-data` on the command line enables demo data, exactly as
 * `CREATE_WITH_DUMMY_DATA=true` does.
 */
async function main(): Promise<void> {
  setConfig(loadConfig(process.env, process.argv.slice(2)));
  const settings = config();
  setLogLevel(settings.logLevel);

  setPool(createPool(settings));
  await awaitDatabase(settings.db.initFailTimeoutMs);
  await migrate(getPool(), MIGRATIONS_DIR);
  await loadSchema();

  const { app } = createApp();
  await runStartupTasks();
  startSchedulers();

  const server: Server = app.listen(settings.serverPort, () => {
    log.info('GiveDay started on port {}', settings.serverPort);
  });

  const shutdown = (signal: string) => {
    log.info('Received {}, shutting down', signal);
    stopSchedulers();
    server.close(() => {
      closePool().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((error) => {
  log.error('Application failed to start', error);
  process.exit(1);
});
