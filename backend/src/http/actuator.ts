import type { Express, Request, Response } from 'express';
import { getPool } from '../db/db.js';

/**
 * The operational endpoints: `/actuator/health` (database included), the liveness and
 * readiness probes used by the container healthcheck, and `/actuator/info`. Details are
 * never shown - only an overall status.
 */

const ACTUATOR_JSON = 'application/vnd.spring-boot.actuator.v3+json';

async function databaseUp(): Promise<boolean> {
  try {
    await getPool().query('select 1');
    return true;
  } catch {
    return false;
  }
}

function send(res: Response, status: number, body: unknown): void {
  res.status(status);
  res.setHeader('Content-Type', ACTUATOR_JSON);
  res.end(JSON.stringify(body));
}

export function actuatorRoutes(app: Express): void {
  const base = (req: Request) => `${req.giveday.secure ? 'https' : 'http'}://${req.headers.host}/actuator`;

  app.get('/actuator', (req, res) => {
    const href = base(req);
    send(res, 200, {
      _links: {
        self: { href, templated: false },
        health: { href: `${href}/health`, templated: false },
        'health-path': { href: `${href}/health/{*path}`, templated: true },
        info: { href: `${href}/info`, templated: false },
      },
    });
  });

  app.get('/actuator/health', async (_req, res) => {
    const up = await databaseUp();
    send(res, up ? 200 : 503, { status: up ? 'UP' : 'DOWN' });
  });

  // The application is alive as long as it can answer at all.
  app.get('/actuator/health/liveness', (_req, res) => send(res, 200, { status: 'UP' }));
  app.get('/actuator/health/livenessState', (_req, res) => send(res, 200, { status: 'UP' }));
  app.get('/actuator/health/ping', (_req, res) => send(res, 200, { status: 'UP' }));

  // Ready once startup (migrations, schema) has completed - which it has, if we are serving.
  app.get('/actuator/health/readiness', (_req, res) => send(res, 200, { status: 'UP' }));
  app.get('/actuator/health/readinessState', (_req, res) => send(res, 200, { status: 'UP' }));

  app.get('/actuator/health/db', async (_req, res) => {
    const up = await databaseUp();
    send(res, up ? 200 : 503, { status: up ? 'UP' : 'DOWN' });
  });

  app.get('/actuator/info', (_req, res) => send(res, 200, {}));
}
