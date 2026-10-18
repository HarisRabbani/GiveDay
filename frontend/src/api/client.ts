import type { FieldError } from './types';

const API_BASE = '/api';
const CSRF_COOKIE_NAME = 'XSRF-TOKEN';
const CSRF_HEADER_NAME = 'X-XSRF-TOKEN';
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Shape of an RFC 9457 `application/problem+json` body, as returned by the backend's GlobalExceptionHandler. */
interface ProblemDetailBody {
  status?: number;
  title?: string;
  detail?: string;
  code?: string;
  errors?: FieldError[];
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly detail?: string;
  readonly errors: FieldError[];

  constructor(params: {
    status: number;
    code?: string;
    detail?: string;
    title?: string;
    errors?: FieldError[];
  }) {
    super(params.detail ?? params.title ?? `Request failed with status ${params.status}`);
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code;
    this.detail = params.detail;
    this.errors = params.errors ?? [];
  }
}

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

let csrfPrimingPromise: Promise<void> | null = null;

/** Issues a harmless GET so the backend sets the XSRF-TOKEN cookie, if it isn't already present. */
async function ensureCsrfCookie(): Promise<void> {
  if (readCookie(CSRF_COOKIE_NAME)) return;
  if (!csrfPrimingPromise) {
    csrfPrimingPromise = fetch(`${API_BASE}/auth/csrf`, { credentials: 'include' })
      .then(() => undefined)
      .finally(() => {
        csrfPrimingPromise = null;
      });
  }
  await csrfPrimingPromise;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const isMutating = MUTATING_METHODS.has(method);

  if (isMutating) {
    await ensureCsrfCookie();
  }

  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    // Let the browser set Content-Type (with the multipart boundary) itself.
    body = options.body;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  if (isMutating) {
    const token = readCookie(CSRF_COOKIE_NAME);
    if (token) headers[CSRF_HEADER_NAME] = token;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    credentials: 'include',
    headers,
    body,
    signal: options.signal,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') ?? '';
  const isJson = contentType.includes('json');
  const payload = isJson
    ? ((await response.json().catch(() => undefined)) as ProblemDetailBody | T | undefined)
    : undefined;

  if (!response.ok) {
    const problem = isJson ? (payload as ProblemDetailBody | undefined) : undefined;
    throw new ApiError({
      status: response.status,
      code: problem?.code,
      detail: problem?.detail,
      title: problem?.title,
      errors: problem?.errors,
    });
  }

  return payload as T;
}

export const apiClient = {
  get: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'POST', body }),
  postForm: <T>(path: string, formData: FormData, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'POST', body: formData }),
  put: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'DELETE' }),
};
