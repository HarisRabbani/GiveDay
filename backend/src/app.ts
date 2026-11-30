import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import compression from 'compression';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { config } from './config.js';
import { registerRoutes } from './api/routes.js';
import { actuatorRoutes } from './http/actuator.js';
import { openApiRoutes } from './http/openapi.js';
import { sendProblem } from './http/problem.js';
import { errorHandler, RouteRegistry } from './http/router.js';
import { SessionStore } from './http/session.js';
import { runWithPrincipal } from './security/currentUser.js';
import { securityChain } from './security/securityChain.js';
import { PACKAGE_ROOT } from './support/paths.js';

/** Paths the server owns: never answered with the SPA shell. */
const SERVER_OWNED_PREFIXES = ['/api/', '/actuator/', '/v3/api-docs', '/swagger-ui'];

const COMPRESSIBLE = /^(text\/html|text\/css|application\/javascript|application\/json|image\/svg\+xml)\b/i;

export interface GiveDayApp {
  app: Express;
  routes: RouteRegistry;
  sessions: SessionStore;
}

/** Where the compiled React application lives: `STATIC_DIR`, else `./public`. */
function staticDirectory(): string {
  return resolve(process.env.STATIC_DIR ?? resolve(PACKAGE_ROOT, 'public'));
}

export function createApp(): GiveDayApp {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);
  app.set('case sensitive routing', true);
  app.set('strict routing', true);
  app.set('query parser', 'simple');

  const sessions = new SessionStore(config().session.timeoutMs);
  const routes = new RouteRegistry();
  registerRoutes(routes);

  app.use(
    compression({
      threshold: 2048,
      filter: (_req, res) => COMPRESSIBLE.test(String(res.getHeader('Content-Type') ?? '')),
    }),
  );
  app.use(securityChain(sessions));
  app.use((req: Request, _res: Response, next: NextFunction) => {
    runWithPrincipal(req.giveday.session.principal(), () => next());
  });

  actuatorRoutes(app);
  if (config().openApiEnabled) {
    openApiRoutes(app, routes);
  }
  routes.mount(app);

  // An /api path no route matched: a wrong method on a real path is 405, anything else 404.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!SERVER_OWNED_PREFIXES.some((prefix) => req.path.startsWith(prefix))) {
      next();
      return;
    }
    const allowed = routes.methodsFor(req.path);
    if (allowed.length > 0) {
      res.setHeader('Allow', allowed.join(', '));
      if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
      }
      sendProblem(req, res, {
        status: 405,
        code: 'method_not_allowed',
        detail: `This endpoint does not accept ${req.method} requests`,
      });
      return;
    }
    sendProblem(req, res, { status: 404, code: 'not_found', detail: 'The requested resource was not found' });
  });

  mountSpa(app);
  app.use(errorHandler);
  return { app, routes, sessions };
}

/**
 * Serves the compiled React application. Any path that is not a real static file and not
 * server-owned resolves to `index.html`, so client-side routes such as
 * `/opportunities/123` survive a full page reload.
 */
function mountSpa(app: Express): void {
  const directory = staticDirectory();
  const index = resolve(directory, 'index.html');
  app.use(express.static(directory, { index: false, cacheControl: false, etag: true, redirect: false }));
  app.use((req: Request, res: Response) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
      }
      sendProblem(req, res, {
        status: 405,
        code: 'method_not_allowed',
        detail: `This endpoint does not accept ${req.method} requests`,
      });
      return;
    }
    if (existsSync(index) && statSync(index).isFile()) {
      res.sendFile(index, { cacheControl: false, lastModified: true });
      return;
    }
    sendProblem(req, res, { status: 404, code: 'not_found', detail: 'The requested resource was not found' });
  });
}
