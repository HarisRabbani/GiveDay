import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function clearCsrfCookie() {
  document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('apiClient CSRF handling', () => {
  beforeEach(() => {
    vi.resetModules();
    clearCsrfCookie();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
  });

  it('does not attach a CSRF header, or prime the cookie, for a GET request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await import('./client');
    await apiClient.get('/things');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers['X-XSRF-TOKEN']).toBeUndefined();
  });

  it('primes the CSRF cookie before the first mutating request, then sends it as a header', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/csrf') {
        // Simulates the backend's Set-Cookie response priming the cookie jar.
        document.cookie = 'XSRF-TOKEN=abc123; path=/';
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(jsonResponse({ created: true }, 201));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await import('./client');
    await apiClient.post('/things', { name: 'New thing' });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/csrf');

    const [, postInit] = fetchMock.mock.calls[1];
    expect(postInit.headers['X-XSRF-TOKEN']).toBe('abc123');
  });

  it('skips priming and reuses an already-present CSRF cookie on a mutating request', async () => {
    document.cookie = 'XSRF-TOKEN=existing-token; path=/';
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await import('./client');
    await apiClient.post('/things/1', { name: 'Updated' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers['X-XSRF-TOKEN']).toBe('existing-token');
  });

  it('throws an ApiError parsed from a problem+json error response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          status: 422,
          title: 'Unprocessable Entity',
          detail: 'Validation failed',
          code: 'VALIDATION_ERROR',
          errors: [{ field: 'email', message: 'must be a valid email address' }],
        },
        422,
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient, ApiError } = await import('./client');

    await expect(apiClient.post('/things', {})).rejects.toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
      errors: [{ field: 'email', message: 'must be a valid email address' }],
    });
    await expect(apiClient.post('/things', {})).rejects.toBeInstanceOf(ApiError);
  });
});
