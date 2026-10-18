import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, request } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';

/**
 * The demo accounts created by `--create-with-dummy-data`.
 * Local development credentials only — documented in the README.
 */
export const DEMO = {
  admin: { email: 'admin@giveday.local', password: 'DemoAdmin123!' },
  volunteer: { email: 'volunteer@giveday.local', password: 'DemoVolunteer123!' },
  organisation: { email: 'organisation@giveday.local', password: 'DemoOrganisation123!' },
};

/**
 * Signs in through the real form, so the test exercises the same path a user does.
 *
 * Sign-in is deliberately rate limited (10 a minute per address). The suite signs each
 * account in once per run and stays well inside that, but a developer re-running a single
 * spec repeatedly can trip it. That is the control working, so the helper waits the window
 * out and tries once more rather than reporting a bare timeout — or failing the security
 * control's own test.
 */
export async function signIn(page: Page, account: { email: string; password: string }) {
  if (!(await attemptSignIn(page, account))) {
    // The window is a minute; give it a little longer than that before the second attempt.
    await page.waitForTimeout(65_000);
    expect(await attemptSignIn(page, account), `sign-in did not succeed for ${account.email}`).toBeTruthy();
  }
}

async function attemptSignIn(page: Page, account: { email: string; password: string }): Promise<boolean> {
  // Who, if anyone, is already signed in. This matters twice over: signing in again as the
  // same account is wasted work that eats into the per-minute rate limit, and signing in as
  // a *different* account without clearing first silently does nothing — /signin redirects
  // an authenticated visitor away, the header still shows an account button, and the check
  // below would report success while the browser was still the previous user.
  const current = await page.request
    .get('/api/auth/me')
    .then(async (response) => (response.ok() ? ((await response.json()).email as string) : null))
    .catch(() => null);

  if (current?.toLowerCase() === account.email.toLowerCase()) {
    await page.goto('/');
    return true;
  }
  if (current) {
    await page.context().clearCookies();
  }

  await page.goto('/signin');
  await page.getByLabel(/email/i).fill(account.email);
  await page.getByLabel(/password/i).fill(account.password);
  await page.getByRole('button', { name: /sign in/i }).click();

  // The header only offers a sign-out control once a session exists.
  const signedIn = page.getByRole('button', { name: /account|sign out|menu/i }).first();
  const problem = page.getByRole('alert').first();

  const outcome = await Promise.race([
    signedIn.waitFor({ state: 'visible', timeout: 20_000 }).then(() => 'signed-in' as const),
    problem.waitFor({ state: 'visible', timeout: 20_000 }).then(() => 'refused' as const),
  ]).catch(() => 'timed-out' as const);

  if (outcome === 'signed-in') return true;
  if (outcome === 'refused') {
    const message = await problem.innerText();
    if (/too many|try again/i.test(message)) return false; // rate limited; the caller waits.
    throw new Error(`Sign-in was refused for ${account.email}: ${message}`);
  }
  throw new Error(`Sign-in for ${account.email} neither succeeded nor reported a problem.`);
}

/**
 * An API context already authenticated as the given account.
 *
 * Used for arranging state that is not the subject of the test — creating a booking so an
 * organisation has something to accept, for instance — so each test spends its time on the
 * flow it actually covers. It authenticates exactly as the browser does: a session cookie
 * plus the CSRF token echoed back in the X-XSRF-TOKEN header.
 *
 * Contexts are cached per account for the whole run. Sign-in is deliberately rate limited
 * (10 a minute per address), so a suite that authenticated afresh in every test would trip
 * its own security control and fail for the wrong reason.
 */
const sessions = new Map<string, { api: APIRequestContext; csrf: string }>();

export async function apiSignIn(
  baseURL: string,
  account: { email: string; password: string },
): Promise<{ api: APIRequestContext; csrf: string }> {
  const cached = sessions.get(account.email);
  if (cached) {
    // Confirm the session is still good; if it lapsed, fall through and sign in again.
    const me = await cached.api.get('/api/auth/me');
    if (me.ok()) {
      return cached;
    }
    sessions.delete(account.email);
  }

  const api = await request.newContext({ baseURL });

  await api.get('/api/auth/csrf');
  const csrf = await csrfToken(api, baseURL);

  let response = await api.post('/api/auth/login', {
    headers: { 'X-XSRF-TOKEN': csrf },
    data: { email: account.email, password: account.password },
  });

  if (response.status() === 429) {
    // The limiter is doing its job — a whole suite run signs each account in once, so this
    // only happens when the suite is run several times inside the same minute. Wait the
    // window out and try once more rather than failing the security control's own test.
    await new Promise((resolve) => setTimeout(resolve, 65_000));
    response = await api.post('/api/auth/login', {
      headers: { 'X-XSRF-TOKEN': csrf },
      data: { email: account.email, password: account.password },
    });
  }

  expect(response.ok(), `sign-in failed for ${account.email}: ${await response.text()}`).toBeTruthy();

  const session = { api, csrf: await csrfToken(api, baseURL) };
  sessions.set(account.email, session);
  return session;
}

async function csrfToken(api: APIRequestContext, baseURL: string): Promise<string> {
  const cookies = await api.storageState();
  const token = cookies.cookies.find((cookie) => cookie.name === 'XSRF-TOKEN');
  if (!token) {
    throw new Error(`No XSRF-TOKEN cookie was issued by ${baseURL}`);
  }
  return token.value;
}

/** Convenience for a mutating API call that needs the CSRF header. */
export async function apiPost(api: APIRequestContext, csrf: string, url: string, data?: unknown) {
  return api.post(url, { headers: { 'X-XSRF-TOKEN': csrf }, data });
}

export async function apiPut(api: APIRequestContext, csrf: string, url: string, data?: unknown) {
  return api.put(url, { headers: { 'X-XSRF-TOKEN': csrf }, data });
}

/**
 * A volunteer account owned by the test suite, shared by every test in the run.
 *
 * Tests that book something use this account rather than the demo volunteer, so they never
 * collide with a booking the demo seed already made — a repeat booking on the same date is
 * correctly refused, and the test would fail for a reason that is not its subject.
 *
 * Registration is deliberately rate limited (5 an hour per address), so the account is
 * created once and then remembered on disk: registering per run would put a ceiling of five
 * runs an hour on the suite, and registering per test would trip the control outright.
 * Delete the file below, or run against a fresh database, to register again.
 */
const AUTH_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '.auth');
const VOLUNTEER_FILE = resolve(AUTH_DIR, 'volunteer.json');
const FOUNDER_FILE = resolve(AUTH_DIR, 'founder.json');

let volunteerRegistration: Promise<{ email: string; password: string }> | undefined;
let founderRegistration: Promise<{ email: string; password: string }> | undefined;

export function registerVolunteer(baseURL: string): Promise<{ email: string; password: string }> {
  volunteerRegistration ??= resolveVolunteer(baseURL, VOLUNTEER_FILE, 'e2e-volunteer');
  return volunteerRegistration;
}

/**
 * An account that founds organisations, kept separate from the volunteer.
 *
 * <p>The organisation-verification journey needs an account whose organisation is new and
 * unverified. One account may found several organisations, so the account itself is
 * remembered between runs and a fresh organisation is created each time — which keeps the
 * suite inside the hourly registration limit while still giving each run a clean subject.
 */
export function registerOrganisationFounder(baseURL: string): Promise<{ email: string; password: string }> {
  founderRegistration ??= resolveVolunteer(baseURL, FOUNDER_FILE, 'e2e-founder');
  return founderRegistration;
}

/** The remembered account if it still works, otherwise a freshly registered one. */
async function resolveVolunteer(
  baseURL: string,
  file: string,
  prefix: string,
): Promise<{ email: string; password: string }> {
  if (existsSync(file)) {
    const remembered = JSON.parse(readFileSync(file, 'utf8'));

    // Checked through the shared helper rather than a raw login. That keeps it to one
    // sign-in per account per run — a separate probe would double it and eat into the
    // ten-a-minute limit — and the session it establishes is the one the tests then use.
    try {
      await apiSignIn(baseURL, remembered);
      return remembered;
    } catch {
      // The account is gone, most likely because the database was rebuilt. Register again.
    }
  }

  const account = await doRegisterVolunteer(baseURL, prefix);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(account, null, 2));
  return account;
}

async function doRegisterVolunteer(
  baseURL: string,
  prefix: string,
): Promise<{ email: string; password: string }> {
  const email = `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10_000)}@example.com`;
  const password = 'EndToEndPassword123!';

  const api = await request.newContext({ baseURL });
  await api.get('/api/auth/csrf');
  const state = await api.storageState();
  const csrf = state.cookies.find((cookie) => cookie.name === 'XSRF-TOKEN')!.value;

  const response = await api.post('/api/auth/register', {
    headers: { 'X-XSRF-TOKEN': csrf },
    data: { email, password, displayName: 'End To End' },
  });
  if (response.status() === 429) {
    throw new Error(
      'Registration is rate limited (5 an hour per address, by design). The suite normally ' +
        'registers once and remembers the account in e2e/.auth/volunteer.json, so this means ' +
        'the database was rebuilt several times within the hour. Wait for the window to pass, ' +
        'or restart the application to clear the in-memory limiter.',
    );
  }
  expect(response.status(), await response.text()).toBe(201);

  return { email, password };
}
