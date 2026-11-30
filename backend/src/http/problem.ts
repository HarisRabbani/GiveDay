import type { Request, Response } from 'express';

/**
 * RFC 9457 problem responses, in the exact shape the frontend and API clients consume:
 * `{ type, title, status, detail, instance, code, timestamp, errors? }`.
 */

export const REASON_PHRASES: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  406: 'Not Acceptable',
  409: 'Conflict',
  413: 'Payload Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

const ERROR_TYPE_BASE = 'https://giveday.local/errors/';

export interface ProblemOptions {
  status: number;
  code: string;
  detail: string;
  /** Extra members, such as `errors`. */
  extra?: Record<string, unknown>;
  /**
   * Problems raised by the exception handler carry a `type` URI per code. Those written by
   * the security filters (unauthenticated, forbidden, suspended account) use `about:blank`.
   */
  typed?: boolean;
}

export function problemBody(req: Request, options: ProblemOptions): Record<string, unknown> {
  return {
    type: options.typed === false ? 'about:blank' : ERROR_TYPE_BASE + options.code,
    title: REASON_PHRASES[options.status] ?? 'Error',
    status: options.status,
    detail: options.detail,
    instance: req.path,
    code: options.code,
    timestamp: new Date().toISOString(),
    ...(options.extra ?? {}),
  };
}

export function sendProblem(req: Request, res: Response, options: ProblemOptions): void {
  if (res.headersSent) {
    res.end();
    return;
  }
  res.status(options.status);
  res.setHeader('Content-Type', 'application/problem+json');
  res.end(JSON.stringify(problemBody(req, options)));
}
