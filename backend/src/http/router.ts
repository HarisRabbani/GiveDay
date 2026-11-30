import type { Express, NextFunction, Request, Response } from 'express';
import {
  ApiException,
  InvalidParameterError,
  MalformedRequestError,
  MissingParameterError,
  OptimisticLockError,
  UnsupportedMediaTypeError,
  UploadTooLargeError,
  ValidationError,
} from '../support/apiException.js';
import { getLogger } from '../support/log.js';
import { sendProblem } from './problem.js';
import type { Principal, RequestSession } from './session.js';
import { validateBody, type InferShape, type ObjectSchema } from './validation.js';

const log = getLogger('GlobalExceptionHandler');

declare module 'express-serve-static-core' {
  interface Request {
    giveday: {
      session: RequestSession;
      /** The socket peer address, before any forwarding header is considered. */
      peerAddress: string;
      secure: boolean;
    };
  }
}

/** Returned by a handler that has written the response itself (file downloads). */
export const HANDLED = Symbol('handled');

export interface RouteContext<B> {
  req: Request;
  res: Response;
  body: B;
  /** The signed-in principal, or undefined for an anonymous caller. */
  principal: Principal | undefined;
  /** The signed-in user's id, or a 401 when the caller is anonymous. */
  userId(): string;
  isPlatformAdmin(): boolean;
}

type AnyShape = Record<string, any>;

export interface RouteOptions<S extends AnyShape | undefined> {
  /** Response status for a successful call; 200 by default. */
  status?: number;
  tag: string;
  summary: string;
  /** JSON request body schema. */
  body?: S extends AnyShape ? ObjectSchema<S> : undefined;
  /** False for `@RequestBody(required = false)`: an absent body binds as null. */
  bodyRequired?: boolean;
  /** Query parameters, for the API description only. */
  query?: string[];
  /** The handler reads the request stream itself (multipart upload). */
  rawBody?: boolean;
}

export interface RouteDefinition {
  method: string;
  path: string;
  options: RouteOptions<any>;
  handler: (ctx: RouteContext<any>) => Promise<unknown>;
}

type BodyOf<S> = S extends AnyShape ? InferShape<S> | null : undefined;

/** Collects route definitions so they can be registered most-specific first. */
export class RouteRegistry {
  readonly routes: RouteDefinition[] = [];

  private add<S extends AnyShape | undefined>(
    method: string,
    path: string,
    options: RouteOptions<S>,
    handler: (ctx: RouteContext<BodyOf<S>>) => Promise<unknown>,
  ): void {
    this.routes.push({ method, path, options, handler });
  }

  get<S extends AnyShape | undefined = undefined>(
    path: string,
    options: RouteOptions<S>,
    handler: (ctx: RouteContext<BodyOf<S>>) => Promise<unknown>,
  ): void {
    this.add('GET', path, options, handler);
  }

  post<S extends AnyShape | undefined = undefined>(
    path: string,
    options: RouteOptions<S>,
    handler: (ctx: RouteContext<BodyOf<S>>) => Promise<unknown>,
  ): void {
    this.add('POST', path, options, handler);
  }

  put<S extends AnyShape | undefined = undefined>(
    path: string,
    options: RouteOptions<S>,
    handler: (ctx: RouteContext<BodyOf<S>>) => Promise<unknown>,
  ): void {
    this.add('PUT', path, options, handler);
  }

  patch<S extends AnyShape | undefined = undefined>(
    path: string,
    options: RouteOptions<S>,
    handler: (ctx: RouteContext<BodyOf<S>>) => Promise<unknown>,
  ): void {
    this.add('PATCH', path, options, handler);
  }

  delete<S extends AnyShape | undefined = undefined>(
    path: string,
    options: RouteOptions<S>,
    handler: (ctx: RouteContext<BodyOf<S>>) => Promise<unknown>,
  ): void {
    this.add('DELETE', path, options, handler);
  }

  /**
   * Registers every route on the app. Literal segments are preferred over variables at
   * the same position, so `/api/opportunities/search` wins over `/api/opportunities/:id`
   * as it did with Spring's pattern ordering.
   */
  mount(app: Express): void {
    const sorted = [...this.routes].sort((a, b) => compareSpecificity(a.path, b.path));
    for (const route of sorted) {
      const method = route.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
      app[method](route.path, (req: Request, res: Response, next: NextFunction) => {
        run(route, req, res).catch(next);
      });
    }
  }

  /** The methods registered for a concrete request path, for 405 responses. */
  methodsFor(path: string): string[] {
    const methods = new Set<string>();
    for (const route of this.routes) {
      if (pathMatches(route.path, path)) {
        methods.add(route.method);
        if (route.method === 'GET') methods.add('HEAD');
      }
    }
    return [...methods];
  }
}

function compareSpecificity(a: string, b: string): number {
  const left = a.split('/');
  const right = b.split('/');
  for (let index = 0; index < Math.min(left.length, right.length); index++) {
    const leftVariable = left[index].startsWith(':');
    const rightVariable = right[index].startsWith(':');
    if (leftVariable !== rightVariable) {
      return leftVariable ? 1 : -1;
    }
  }
  return 0;
}

function pathMatches(pattern: string, path: string): boolean {
  const patternSegments = pattern.split('/');
  const pathSegments = path.split('/');
  if (patternSegments.length !== pathSegments.length) return false;
  return patternSegments.every(
    (segment, index) => segment.startsWith(':') ? pathSegments[index] !== '' : segment === pathSegments[index],
  );
}

const JSON_TYPE = /^application\/(json|[\w.+-]+\+json)\s*(;.*)?$/i;

function hasBody(req: Request): boolean {
  const length = req.headers['content-length'];
  if (length !== undefined) return Number(length) > 0;
  return req.headers['transfer-encoding'] !== undefined;
}

async function readText(req: Request, limit: number): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) {
      throw new MalformedRequestError('Request body too large');
    }
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Reads a JSON body as Spring's message converter did. */
async function readJsonBody(req: Request, required: boolean): Promise<unknown> {
  if (!hasBody(req)) {
    if (required) throw new MalformedRequestError('Required request body is missing');
    return null;
  }
  const contentType = req.headers['content-type'];
  if (!contentType || !JSON_TYPE.test(contentType)) {
    throw new UnsupportedMediaTypeError();
  }
  const text = await readText(req, 25 * 1024 * 1024);
  if (text.trim() === '') {
    if (required) throw new MalformedRequestError('Required request body is missing');
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new MalformedRequestError('Malformed JSON');
  }
  if (parsed === null && required) {
    throw new MalformedRequestError('Required request body is missing');
  }
  return parsed;
}

async function run(route: RouteDefinition, req: Request, res: Response): Promise<void> {
  let body: unknown = undefined;
  if (route.options.body) {
    const raw = await readJsonBody(req, route.options.bodyRequired !== false);
    body = raw === null ? null : validateBody(route.options.body, raw);
  } else if (!route.options.rawBody && hasBody(req)) {
    // Drain an unexpected body so the connection can be reused.
    req.resume();
  }
  const principal = req.giveday.session.principal();
  const ctx: RouteContext<unknown> = {
    req,
    res,
    body,
    principal,
    userId() {
      if (!principal) throw ApiException.unauthenticated();
      return principal.id;
    },
    isPlatformAdmin() {
      return principal?.roles.includes('PLATFORM_ADMIN') ?? false;
    },
  };
  const result = await route.handler(ctx);
  if (result === HANDLED) {
    return;
  }
  const status = route.options.status ?? 200;
  if (result === undefined) {
    res.status(status).end();
    return;
  }
  res.status(status);
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(result));
}

/** Translates any error into an RFC 9457 problem response, never leaking internals. */
export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof ApiException) {
    sendProblem(req, res, { status: error.status, code: error.code, detail: error.message });
  } else if (error instanceof ValidationError) {
    sendProblem(req, res, {
      status: 400,
      code: 'validation_failed',
      detail: 'The submitted values are not valid',
      extra: { errors: error.violations },
    });
  } else if (error instanceof MissingParameterError) {
    sendProblem(req, res, {
      status: 400,
      code: 'missing_parameter',
      detail: 'A required parameter is missing',
      extra: { errors: [{ field: error.parameter, message: 'This parameter is required' }] },
    });
  } else if (error instanceof InvalidParameterError) {
    sendProblem(req, res, {
      status: 400,
      code: 'invalid_parameter',
      detail: 'A parameter has the wrong format',
      extra: { errors: [{ field: error.parameter, message: 'This value has an unexpected format' }] },
    });
  } else if (error instanceof MalformedRequestError || isBodyParserError(error)) {
    sendProblem(req, res, {
      status: 400,
      code: 'malformed_request',
      detail: 'The request body could not be read',
    });
  } else if (error instanceof UploadTooLargeError) {
    sendProblem(req, res, {
      status: 413,
      code: 'upload_too_large',
      detail: 'The uploaded file is larger than the permitted maximum',
    });
  } else if (error instanceof OptimisticLockError) {
    sendProblem(req, res, {
      status: 409,
      code: 'concurrent_modification',
      detail: 'Someone else changed this at the same time. Reload and try again.',
    });
  } else if (error instanceof UnsupportedMediaTypeError) {
    sendProblem(req, res, {
      status: 415,
      code: 'unsupported_media_type',
      detail: 'This endpoint does not accept that content type',
    });
  } else {
    log.error('Unhandled exception for {} {}', req.method, req.path, error);
    sendProblem(req, res, {
      status: 500,
      code: 'internal_error',
      detail: 'Something went wrong. Please try again.',
    });
  }
}

function isBodyParserError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { type?: string }).type === 'entity.parse.failed';
}
