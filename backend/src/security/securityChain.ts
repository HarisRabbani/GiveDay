import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { config } from '../config.js';
import { queryOne } from '../db/db.js';
import { sendProblem } from '../http/problem.js';
import { attachSession, parseCookies, SESSION_COOKIE, setCookie, type SessionStore } from '../http/session.js';
import { getLogger } from '../support/log.js';

const log = getLogger('AccountStatusFilter');

export const CSRF_COOKIE = 'XSRF-TOKEN';
const CSRF_HEADER = 'x-xsrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'TRACE', 'OPTIONS']);
const ALLOWED_METHODS = new Set(['DELETE', 'GET', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT']);

/** Login and registration are the two mutating endpoints a caller reaches before holding a token. */
const CSRF_EXEMPT = new Set(['/api/auth/login', '/api/auth/register']);

/**
 * The three endpoints a suspended caller still legitimately needs: reading who they are
 * (the SPA uses the status to show the suspended notice rather than a bare error),
 * obtaining a CSRF token, and signing out. Everything else under /api is checked.
 */
const ACCOUNT_STATUS_EXEMPT = new Set(['/api/auth/me', '/api/auth/csrf', '/api/auth/logout']);

/** GET endpoints anyone may call without signing in. `*` is one path segment, `**` any rest. */
const PUBLIC_GET = [
  '/api/reference/**',
  '/api/opportunities',
  '/api/opportunities/search',
  '/api/opportunities/featured',
  '/api/opportunities/by-organisation/*',
  '/api/opportunities/map',
  '/api/opportunities/*',
  '/api/opportunities/*/slots',
  '/api/opportunities/*/reviews',
  '/api/opportunity-slots/*',
  '/api/organisations',
  '/api/organisations/slug/**',
  '/api/organisations/*/public',
  '/api/organisations/*/reviews',
  '/api/media/*/file',
  '/api/media/*/thumbnail',
].map(compilePattern);

const PUBLIC_ANY = ['/api/auth/**', '/actuator/health', '/actuator/health/**', '/actuator/info', '/v3/api-docs/**',
  '/swagger-ui/**', '/swagger-ui.html'].map(compilePattern);

function compilePattern(pattern: string): RegExp {
  let source = '';
  for (const segment of pattern.split('/').slice(1)) {
    if (segment === '**') source += '(?:/.*)?';
    else if (segment === '*') source += '/[^/]+';
    else source += '/' + escape(segment);
  }
  return new RegExp(`^${source}$`);
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesAny(patterns: RegExp[], path: string): boolean {
  return patterns.some((pattern) => pattern.test(path));
}

/** Socket address in the form an operator writes in TRUSTED_PROXIES. */
export function normaliseAddress(address: string | undefined): string {
  if (!address) return 'unknown';
  if (address.startsWith('::ffff:') && address.includes('.')) return address.slice(7);
  if (address === '::1') return '0:0:0:0:0:0:0:1';
  return address;
}

function isSecureRequest(req: Request): boolean {
  if ((req.socket as { encrypted?: boolean }).encrypted) return true;
  const forwarded = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return proto?.split(',')[0].trim().toLowerCase() === 'https';
}

/**
 * Rejects request paths that are not normalised or that smuggle path syntax through
 * encoding, as Spring Security's strict firewall did, so no later step can be confused
 * about which resource is being asked for.
 */
function firewall(req: Request, res: Response, next: NextFunction): void {
  const raw = req.originalUrl.split('?')[0];
  const lower = raw.toLowerCase();
  const rejected =
    !ALLOWED_METHODS.has(req.method) ||
    raw.includes('//') ||
    raw.includes('\\') ||
    raw.includes(';') ||
    /%(2e|2f|5c|25|3b|00|0a|0d)/.test(lower) ||
    /(^|\/)\.\.?(\/|$)/.test(raw) ||
    /[\x00-\x1f\x7f]/.test(raw);
  if (rejected) {
    res.status(400).end();
    return;
  }
  next();
}

function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Cache-Control', 'no-cache, no-store, max-age=0, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  const csp = config().security.contentSecurityPolicy;
  if (csp.trim() !== '') {
    res.setHeader('Content-Security-Policy', csp);
  }
  if (req.giveday.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000 ; includeSubDomains');
  }
  next();
}

const CORS_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
const CORS_HEADERS = ['content-type', 'accept', 'x-xsrf-token', 'authorization'];

/**
 * Production is same-origin: the React build is served by this application, so no CORS
 * configuration applies. Development origins are opt-in and never a wildcard.
 */
function cors(req: Request, res: Response, next: NextFunction): void {
  const origins = config().security.devOrigins;
  const origin = req.headers.origin;
  if (origins.length === 0 || !origin || !req.path.startsWith('/api/')) {
    next();
    return;
  }
  const self = `${req.giveday.secure ? 'https' : 'http'}://${req.headers.host}`;
  if (origin === self) {
    next();
    return;
  }
  res.append('Vary', 'Origin');
  const preflight = req.method === 'OPTIONS' && req.headers['access-control-request-method'] !== undefined;
  if (preflight) {
    res.append('Vary', 'Access-Control-Request-Method');
    res.append('Vary', 'Access-Control-Request-Headers');
  }
  if (!origins.includes(origin)) {
    res.status(403).end('Invalid CORS request');
    return;
  }
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  if (preflight) {
    const requestedMethod = String(req.headers['access-control-request-method']).toUpperCase();
    const requestedHeaders = String(req.headers['access-control-request-headers'] ?? '')
      .split(',')
      .map((header) => header.trim())
      .filter((header) => header !== '');
    if (
      !CORS_METHODS.includes(requestedMethod) ||
      requestedHeaders.some((header) => !CORS_HEADERS.includes(header.toLowerCase()))
    ) {
      res.status(403).end('Invalid CORS request');
      return;
    }
    res.setHeader('Access-Control-Allow-Methods', CORS_METHODS.join(','));
    if (requestedHeaders.length > 0) {
      res.setHeader('Access-Control-Allow-Headers', requestedHeaders.join(', '));
    }
    res.setHeader('Access-Control-Max-Age', '3600');
    res.status(200).end();
    return;
  }
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  next();
}

/**
 * Re-checks the signed-in account's status on every authenticated API request, and
 * refuses the request if it is no longer active.
 *
 * The principal is built once, at sign-in, and then lives in the session. Without this
 * check, suspending someone stops them signing in again but leaves any session they
 * already hold fully usable, which is precisely the case a moderator is trying to stop.
 * The session is deliberately left intact: it grants nothing beyond "who am I", a CSRF
 * token and sign-out, and keeping it lets the SPA show the suspended notice.
 */
async function accountStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  const path = req.path;
  const principal = req.giveday.session.principal();
  if (!path.startsWith('/api/') || ACCOUNT_STATUS_EXEMPT.has(path) || !principal) {
    next();
    return;
  }
  const row = await queryOne<{ status: string }>('select status from app_user where id = $1', [principal.id]);
  const status = row?.status ?? null;
  if (status === 'ACTIVE') {
    next();
    return;
  }
  log.info('Refusing request from account {} - status is now {}', principal.id, status);
  const suspended = status === 'SUSPENDED';
  sendProblem(req, res, {
    status: 403,
    code: suspended ? 'account_suspended' : 'account_inactive',
    detail: suspended
      ? 'This account is suspended. Contact support if you think that is a mistake.'
      : 'This account is no longer active.',
    typed: false,
  });
}

function sameToken(expected: string, actual: string | undefined): boolean {
  if (!actual) return false;
  const left = Buffer.from(expected);
  const right = Buffer.from(actual);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Cookie-based CSRF protection for a single page application. The token lives in the
 * readable `XSRF-TOKEN` cookie and must be echoed in the `X-XSRF-TOKEN` header on every
 * mutating request. A caller without the cookie is issued one on any response.
 */
function csrf(req: Request, res: Response, next: NextFunction): void {
  const cookies = parseCookies(req.headers.cookie);
  let token = cookies[CSRF_COOKIE];
  if (!token) {
    token = randomUUID();
    setCookie(res, CSRF_COOKIE, token, { secure: req.giveday.secure });
  }
  if (SAFE_METHODS.has(req.method) || CSRF_EXEMPT.has(req.path)) {
    next();
    return;
  }
  const header = req.headers[CSRF_HEADER];
  const supplied = Array.isArray(header) ? header[0] : header;
  if (!sameToken(token, supplied)) {
    sendProblem(req, res, {
      status: 403,
      code: 'forbidden',
      detail: 'You do not have access to this resource',
      typed: false,
    });
    return;
  }
  next();
}

/** Sign-out: ends the session, clears both cookies and answers 204. */
function logout(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== 'POST' || req.path !== '/api/auth/logout') {
    next();
    return;
  }
  req.giveday.session.invalidate();
  setCookie(res, SESSION_COOKIE, '', { maxAgeSeconds: 0 });
  setCookie(res, CSRF_COOKIE, '', { maxAgeSeconds: 0, secure: req.giveday.secure });
  res.status(204).end();
}

/** The URL rules: public reads, open auth endpoints, admin-only administration, signed-in API. */
function authorise(req: Request, res: Response, next: NextFunction): void {
  const path = req.path;
  const principal = req.giveday.session.principal();
  const isApi = path === '/api' || path.startsWith('/api/');
  // Any path outside /api is an SPA route, a static file or an operational endpoint.
  if (!isApi || (req.method === 'GET' && matchesAny(PUBLIC_GET, path)) || matchesAny(PUBLIC_ANY, path)) {
    next();
    return;
  }
  if (!principal) {
    sendProblem(req, res, {
      status: 401,
      code: 'unauthenticated',
      detail: 'Authentication is required',
      typed: false,
    });
    return;
  }
  if (path.startsWith('/api/admin/') || path === '/api/admin') {
    if (!principal.roles.includes('PLATFORM_ADMIN')) {
      sendProblem(req, res, {
        status: 403,
        code: 'forbidden',
        detail: 'You do not have access to this resource',
        typed: false,
      });
      return;
    }
  }
  next();
}

export function securityChain(store: SessionStore): RequestHandler[] {
  const context: RequestHandler = (req, res, next) => {
    req.giveday = {
      session: attachSession(req, res, store, config().session.cookieSecure),
      peerAddress: normaliseAddress(req.socket.remoteAddress),
      secure: isSecureRequest(req),
    };
    next();
  };
  const asyncStep =
    (step: (req: Request, res: Response, next: NextFunction) => Promise<void>): RequestHandler =>
    (req, res, next) => {
      step(req, res, next).catch(next);
    };
  return [firewall, context, securityHeaders, asyncStep(accountStatus), cors, csrf, logout, authorise];
}

/**
 * Identifies the caller for rate limiting.
 *
 * `X-Forwarded-For` is believed only when the immediate peer is one of the configured
 * trusted proxies. Any client can set that header, so honouring it unconditionally would
 * let a caller mint a fresh rate-limit bucket per request.
 */
export function clientIdentity(req: Request): string {
  const peer = req.giveday.peerAddress;
  if (!config().security.trustedProxies.includes(peer)) {
    return peer;
  }
  const forwarded = req.headers['x-forwarded-for'];
  const value = Array.isArray(forwarded) ? forwarded.join(',') : forwarded;
  if (value && value.trim() !== '') {
    const comma = value.indexOf(',');
    return (comma > 0 ? value.slice(0, comma) : value).trim();
  }
  return peer;
}
