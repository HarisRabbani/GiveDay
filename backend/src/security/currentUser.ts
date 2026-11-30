import { AsyncLocalStorage } from 'node:async_hooks';
import type { Principal } from '../http/session.js';
import { ApiException } from '../support/apiException.js';

/**
 * Single access point for the authenticated principal of the request being served.
 *
 * Services ask here rather than threading the request through, which keeps the
 * authorisation checks easy to find and to test. Outside a request (a scheduled job) there
 * is no principal.
 */
const requestPrincipal = new AsyncLocalStorage<{ principal: Principal | undefined }>();

export function runWithPrincipal<T>(principal: Principal | undefined, work: () => T): T {
  return requestPrincipal.run({ principal }, work);
}

export function findPrincipal(): Principal | undefined {
  return requestPrincipal.getStore()?.principal;
}

/** The authenticated principal, or 401 if the request is anonymous. */
export function requirePrincipal(): Principal {
  const principal = findPrincipal();
  if (!principal) {
    throw ApiException.unauthenticated();
  }
  return principal;
}

export function isPlatformAdmin(): boolean {
  return findPrincipal()?.roles.includes('PLATFORM_ADMIN') ?? false;
}
