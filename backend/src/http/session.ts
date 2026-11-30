import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';

/**
 * Server-side sessions held in memory, keyed by an unguessable id carried in the
 * `GIVEDAY_SESSION` cookie (HttpOnly, SameSite=Lax, Secure in production).
 *
 * GiveDay deploys as a single application container, so the in-process store is the right
 * size for the problem, exactly as the servlet container's sessions were. A session expires
 * after the configured period of inactivity.
 */

export const SESSION_COOKIE = 'GIVEDAY_SESSION';

/**
 * The authenticated principal held in the session. Deliberately scalar values only, built
 * once at sign-in - roles included, as Spring Security's authorities were.
 */
export interface Principal {
  id: string;
  email: string;
  displayName: string;
  roles: string[];
  emailVerified: boolean;
}

interface StoredSession {
  id: string;
  principal?: Principal;
  lastAccessed: number;
}

export class SessionStore {
  private readonly sessions = new Map<string, StoredSession>();
  private lastSweep = Date.now();

  constructor(private readonly timeoutMs: number) {}

  private newId(): string {
    return randomBytes(24).toString('base64url');
  }

  get(id: string | undefined): StoredSession | undefined {
    if (!id) return undefined;
    this.sweepIfDue();
    const session = this.sessions.get(id);
    if (!session) return undefined;
    if (Date.now() - session.lastAccessed > this.timeoutMs) {
      this.sessions.delete(id);
      return undefined;
    }
    session.lastAccessed = Date.now();
    return session;
  }

  create(): StoredSession {
    const session: StoredSession = { id: this.newId(), lastAccessed: Date.now() };
    this.sessions.set(session.id, session);
    return session;
  }

  /** Gives an existing session a fresh id, keeping its contents (session fixation defence). */
  rotate(session: StoredSession): StoredSession {
    this.sessions.delete(session.id);
    session.id = this.newId();
    session.lastAccessed = Date.now();
    this.sessions.set(session.id, session);
    return session;
  }

  invalidate(id: string): void {
    this.sessions.delete(id);
  }

  /** Drops expired sessions at most once a minute, so the map stays bounded. */
  private sweepIfDue(): void {
    const current = Date.now();
    if (current - this.lastSweep < 60_000) return;
    this.lastSweep = current;
    for (const [id, session] of this.sessions) {
      if (current - session.lastAccessed > this.timeoutMs) {
        this.sessions.delete(id);
      }
    }
  }
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    if (!name || name in cookies) continue;
    let value = part.slice(index + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  return cookies;
}

export interface CookieOptions {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Lax' | 'Strict' | 'None';
  maxAgeSeconds?: number;
  path?: string;
}

/** Appends a Set-Cookie header without disturbing any already set on the response. */
export function setCookie(res: Response, name: string, value: string, options: CookieOptions = {}): void {
  let cookie = `${name}=${value}; Path=${options.path ?? '/'}`;
  if (options.maxAgeSeconds !== undefined) {
    cookie += `; Max-Age=${options.maxAgeSeconds}`;
    if (options.maxAgeSeconds === 0) cookie += '; Expires=Thu, 01 Jan 1970 00:00:00 GMT';
  }
  if (options.secure) cookie += '; Secure';
  if (options.httpOnly) cookie += '; HttpOnly';
  if (options.sameSite) cookie += `; SameSite=${options.sameSite}`;
  const existing = res.getHeader('Set-Cookie');
  const list = existing === undefined ? [] : Array.isArray(existing) ? existing : [String(existing)];
  // A later write for the same cookie replaces an earlier one in this response.
  const filtered = list.filter((entry) => !entry.startsWith(`${name}=`));
  res.setHeader('Set-Cookie', [...filtered, cookie]);
}

/** Per-request view of the session, attached by the session middleware. */
export interface RequestSession {
  principal(): Principal | undefined;
  /** Signs the principal in, creating the session or rotating its id. */
  signIn(principal: Principal): void;
  /** Rotates the session id, creating a session when there is none. */
  rotate(): void;
  invalidate(): void;
}

export function attachSession(
  req: Request,
  res: Response,
  store: SessionStore,
  cookieSecure: boolean,
): RequestSession {
  const cookies = parseCookies(req.headers.cookie);
  let session = store.get(cookies[SESSION_COOKIE]);
  const writeCookie = () => {
    if (session) {
      setCookie(res, SESSION_COOKIE, session.id, { httpOnly: true, secure: cookieSecure, sameSite: 'Lax' });
    }
  };
  return {
    principal: () => session?.principal,
    signIn(principal) {
      session = session ? store.rotate(session) : store.create();
      session.principal = principal;
      writeCookie();
    },
    rotate() {
      session = session ? store.rotate(session) : store.create();
      writeCookie();
    },
    invalidate() {
      if (session) {
        store.invalidate(session.id);
        session = undefined;
      }
    },
  };
}
