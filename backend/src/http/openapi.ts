import type { Express } from 'express';
import express from 'express';
import { getAbsoluteFSPath } from 'swagger-ui-dist';
import { config } from '../config.js';
import type { RouteRegistry } from './router.js';

/**
 * The OpenAPI 3 description at `/v3/api-docs`, generated from the registered routes and
 * their request schemas so it can never drift from what the server accepts, plus Swagger
 * UI at `/swagger-ui.html`. Both are off under the `prod` profile unless OPENAPI_ENABLED
 * says otherwise.
 */

const DESCRIPTION = `REST API for GiveDay, a UK volunteering marketplace.

Authentication uses a same-origin session cookie. Sign in via
\`POST /api/auth/login\`; the response sets the \`GIVEDAY_SESSION\`
cookie. Mutating requests additionally require the CSRF token
from the \`XSRF-TOKEN\` cookie to be echoed in the \`X-XSRF-TOKEN\`
header. Call \`GET /api/auth/csrf\` to obtain one.

Errors follow RFC 9457 (\`application/problem+json\`) and carry a
machine-readable \`code\`; validation failures include an \`errors\`
array of \`{field, message}\`.
`;

const STATUS_DESCRIPTIONS: Record<number, string> = {
  200: 'OK',
  201: 'Created',
  202: 'Accepted',
  204: 'No Content',
};

function operationId(method: string, path: string): string {
  const words = path
    .replace(/^\/api\//, '')
    .split(/[/-]/)
    .filter((word) => word !== '')
    .map((word) => (word.startsWith(':') ? 'by ' + word.slice(1) : word));
  const camel = words
    .join(' ')
    .split(' ')
    .map((word, index) => (index === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join('');
  return method.toLowerCase() + camel.charAt(0).toUpperCase() + camel.slice(1);
}

export function buildOpenApi(routes: RouteRegistry): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const route of routes.routes) {
    const openApiPath = route.path.replace(/:([A-Za-z]+)/g, '{$1}');
    const parameters: unknown[] = [];
    for (const match of route.path.matchAll(/:([A-Za-z]+)/g)) {
      parameters.push({
        name: match[1],
        in: 'path',
        required: true,
        schema: match[1] === 'slug' ? { type: 'string' } : { type: 'string', format: 'uuid' },
      });
    }
    for (const name of route.options.query ?? []) {
      parameters.push({ name, in: 'query', required: false, schema: { type: 'string' } });
    }
    const status = route.options.status ?? 200;
    const operation: Record<string, unknown> = {
      tags: [route.options.tag],
      summary: route.options.summary,
      operationId: operationId(route.method, route.path),
      parameters,
      responses: {
        [String(status)]: { description: STATUS_DESCRIPTIONS[status] ?? 'OK' },
        default: {
          description: 'An RFC 9457 problem',
          content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/ProblemDetail' } } },
        },
      },
    };
    if (route.options.body) {
      operation.requestBody = {
        required: route.options.bodyRequired !== false,
        content: { 'application/json': { schema: route.options.body.jsonSchema() } },
      };
    }
    if (route.options.rawBody) {
      operation.requestBody = {
        required: true,
        content: {
          'multipart/form-data': {
            schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } }, required: ['file'] },
          },
        },
      };
    }
    paths[openApiPath] ??= {};
    paths[openApiPath][route.method.toLowerCase()] = operation;
  }
  return {
    openapi: '3.0.1',
    info: {
      title: 'GiveDay API',
      description: DESCRIPTION,
      contact: { name: 'GiveDay' },
      license: { name: 'Proprietary' },
      version: '1.0.0',
    },
    servers: [{ url: config().appUrl, description: 'GiveDay' }],
    paths: Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b))),
    components: {
      schemas: {
        ProblemDetail: {
          type: 'object',
          properties: {
            type: { type: 'string', format: 'uri' },
            title: { type: 'string' },
            status: { type: 'integer' },
            detail: { type: 'string' },
            instance: { type: 'string', format: 'uri' },
            code: { type: 'string' },
            timestamp: { type: 'string', format: 'date-time' },
            errors: {
              type: 'array',
              items: { type: 'object', properties: { field: { type: 'string' }, message: { type: 'string' } } },
            },
          },
        },
      },
      securitySchemes: {
        sessionCookie: {
          type: 'apiKey',
          description: 'Session cookie issued by POST /api/auth/login',
          name: 'GIVEDAY_SESSION',
          in: 'cookie',
        },
      },
    },
  };
}

const INITIALIZER = `window.onload = function () {
  window.ui = SwaggerUIBundle({
    url: '/v3/api-docs',
    dom_id: '#swagger-ui',
    deepLinking: true,
    operationsSorter: 'alpha',
    tagsSorter: 'alpha',
    presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
    plugins: [SwaggerUIBundle.plugins.DownloadUrl],
    layout: 'StandaloneLayout',
  });
};
`;

export function openApiRoutes(app: Express, routes: RouteRegistry): void {
  let document: string | undefined;
  app.get('/v3/api-docs', (_req, res) => {
    document ??= JSON.stringify(buildOpenApi(routes));
    res.setHeader('Content-Type', 'application/json');
    res.end(document);
  });
  app.get('/swagger-ui.html', (_req, res) => {
    res.redirect(302, '/swagger-ui/index.html');
  });
  app.get('/swagger-ui/swagger-initializer.js', (_req, res) => {
    res.setHeader('Content-Type', 'application/javascript');
    res.end(INITIALIZER);
  });
  app.use('/swagger-ui', express.static(getAbsoluteFSPath(), { index: false, cacheControl: false }));
}
