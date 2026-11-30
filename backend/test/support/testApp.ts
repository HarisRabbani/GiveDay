import { rmSync } from 'node:fs';
import type { Express } from 'express';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, inject } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadConfig, setConfig, type GiveDayConfig } from '../../src/config.js';
import { closePool, loadSchema, query, setPool } from '../../src/db/db.js';
import { emailSender } from '../../src/notification/emailSender.js';
import { rateLimiter } from '../../src/security/rateLimiter.js';
import { clearCache } from '../../src/service/referenceDataService.js';
import { resetMediaStorage } from '../../src/storage/localMediaStorage.js';
import { setClock } from '../../src/support/clock.js';
import { setLogLevel } from '../../src/support/log.js';
import { TestDataFactory } from './factory.js';

/** Settings every test run uses, mirroring the original test profile. */
export const TEST_ENV: Record<string, string> = {
  APP_URL: 'http://localhost:8080',
  BCRYPT_STRENGTH: '4',
  RATE_LIMIT_ENABLED: 'false',
  EMAIL_ENABLED: 'false',
  UPLOAD_DIR: './target/test-uploads',
  CREATE_WITH_DUMMY_DATA: 'false',
  ALLOW_DUMMY_DATA_IN_PRODUCTION: 'false',
  BOOTSTRAP_ADMIN_EMAIL: '',
  BOOTSTRAP_ADMIN_PASSWORD: '',
  COOKIE_SECURE: 'false',
  LOG_LEVEL: 'WARN',
};

export function testConfig(overrides: Record<string, string> = {}): GiveDayConfig {
  return loadConfig({ ...TEST_ENV, ...overrides });
}

export interface TestContext {
  app: Express;
  factory: TestDataFactory;
  /** An HTTP client with no session, still sending the CSRF token on mutations. */
  anonymous(): Promise<Client>;
  /** A client signed in through the real login endpoint. */
  signIn(email: string, password?: string): Promise<Client>;
  /** Replaces the configuration for the rest of the file and rebuilds the app. */
  reconfigure(overrides: Record<string, string>): void;
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete' | 'head' | 'options';

/**
 * A cookie-keeping client that behaves like the SPA: it fetches the XSRF-TOKEN cookie
 * once and echoes it in the X-XSRF-TOKEN header on every mutating request.
 */
export class Client {
  readonly agent: ReturnType<typeof request.agent>;
  private csrf: string | undefined;

  constructor(app: Express) {
    this.agent = request.agent(app);
  }

  async primeCsrf(): Promise<void> {
    const response = await this.agent.get('/api/auth/csrf');
    const cookies = ([] as string[]).concat(response.headers['set-cookie'] ?? []);
    const cookie = cookies.find((value) => value.startsWith('XSRF-TOKEN='));
    if (cookie) {
      this.csrf = cookie.split(';')[0].slice('XSRF-TOKEN='.length);
    }
  }

  private call(method: Method, path: string) {
    const test = this.agent[method](path);
    if (method !== 'get' && method !== 'head' && method !== 'options' && this.csrf) {
      test.set('X-XSRF-TOKEN', this.csrf);
    }
    return test;
  }

  get(path: string) {
    return this.call('get', path);
  }

  post(path: string, body?: unknown) {
    const test = this.call('post', path);
    return body === undefined ? test : test.send(body as object);
  }

  put(path: string, body?: unknown) {
    const test = this.call('put', path);
    return body === undefined ? test : test.send(body as object);
  }

  patch(path: string, body?: unknown) {
    const test = this.call('patch', path);
    return body === undefined ? test : test.send(body as object);
  }

  delete(path: string) {
    return this.call('delete', path);
  }

  /** A mutation sent deliberately without the CSRF header. */
  postWithoutCsrf(path: string, body?: unknown) {
    const test = this.agent.post(path);
    return body === undefined ? test : test.send(body as object);
  }
}

/**
 * Registers the hooks an integration test file needs: configuration, a pool on the run's
 * throwaway database, the schema, and a fresh app. Each file starts with clean in-memory
 * state (sessions, rate limiter, clock); the database is shared, as it was originally.
 */
export function useTestApp(overrides: Record<string, string> = {}): TestContext {
  let app: Express | undefined;
  let factory: TestDataFactory | undefined;

  const build = (extra: Record<string, string>) => {
    setConfig(testConfig({ ...overrides, ...extra }));
    resetMediaStorage();
    clearCache();
    rateLimiter.reset();
    app = createApp().app;
  };

  beforeAll(async () => {
    setLogLevel('WARN');
    setPool(new pg.Pool({ connectionString: inject('databaseUrl'), max: 10 }));
    await loadSchema();
    build({});
    factory = new TestDataFactory();
  });

  beforeEach(() => {
    setClock();
    rateLimiter.reset();
    emailSender.capture = true;
    emailSender.captured.length = 0;
  });

  afterAll(async () => {
    setClock();
    await closePool();
    rmSync('./target/test-uploads', { recursive: true, force: true });
  });

  return {
    get app() {
      return app!;
    },
    get factory() {
      return factory!;
    },
    async anonymous() {
      const client = new Client(app!);
      await client.primeCsrf();
      return client;
    },
    async signIn(email: string, password = TestDataFactory.PASSWORD) {
      const client = new Client(app!);
      await client.primeCsrf();
      const response = await client.post('/api/auth/login', { email, password });
      if (response.status !== 200) {
        throw new Error(`Sign-in failed for ${email}: ${response.status} ${JSON.stringify(response.body)}`);
      }
      return client;
    },
    reconfigure(extra: Record<string, string>) {
      build(extra);
    },
  };
}

/** Deletes every row of the given tables (and their dependants). */
export async function truncate(...tables: string[]): Promise<void> {
  await query(`truncate ${tables.join(', ')} cascade`);
}
