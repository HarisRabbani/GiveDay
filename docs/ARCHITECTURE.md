# Architecture

GiveDay runs as one Node.js application alongside PostgreSQL. The React single-page app,
JSON API, scheduled jobs and email delivery share one application process and public origin.

```mermaid
flowchart LR
  Browser -->|HTML, CSS, JS, API| App[Node.js 24 / Express]
  App -->|SQL transactions| DB[(PostgreSQL 16)]
  App -->|SMTP| Mail[SMTP server or Mailpit]
  App -->|images and generated files| Volume[Uploads volume]
```

## Request flow

Express security middleware establishes request security headers, session state and the
current principal before route handlers run. API routes validate input, call service
functions for business rules and persistence, then map database rows to response DTOs.
Database access uses parameterised PostgreSQL queries through `pg`. Errors are translated
to RFC 9457 problem responses. Unmatched non-API GET paths serve the frontend's
`index.html`, which supports client-side routes after refresh.

Sessions are stored server-side in memory and identified by an HttpOnly cookie. Mutating
requests require the CSRF token from the readable `XSRF-TOKEN` cookie in the
`X-XSRF-TOKEN` header. The app applies object-level authorization in services before
reading or changing records scoped to a person or organisation.

## Code layout

```text
backend/
  db/migration/   Versioned PostgreSQL schema and reference-data scripts
  resources/      Bundled data such as the UK location gazetteer
  src/api/        Route registration and endpoint handlers
  src/service/    Domain workflows and authorization rules
  src/repository/ SQL query helpers
  src/search/     Search criteria, SQL construction and ranking
  src/security/   Session identity, rate limits, password hashing and policy
  src/seed/       Deterministic demonstration data
  src/storage/    Image processing and local upload storage
  test/           Vitest unit and PostgreSQL integration tests
frontend/         React SPA, built into backend/public for deployment
e2e/              Playwright browser tests
```

The API uses TypeScript and native ES modules. Tests target observable HTTP behaviour or
business rules, with PostgreSQL used for database integration and concurrency coverage.

## Database and startup

`backend/db/migration/V<n>__description.sql` files are immutable once applied. The
migration runner writes Flyway's `flyway_schema_history` format and uses Flyway-compatible
checksums. It validates history before applying pending migrations, so an installation
created by the prior Java backend can continue without rebuilding its database. Startup
waits for the database, applies migrations, loads reference data, runs bootstrap and
optional demo-seed tasks, then starts scheduled jobs and the HTTP server.

The service uses transactions for multi-row workflows. Booking and waitlist capacity paths
take row locks and enforce invariants in PostgreSQL as well as in application code.

## Deployment

Docker builds the frontend and backend in Node 24 Alpine stages. The production image
contains the compiled app, static frontend, migration files, runtime dependencies and
DejaVu fonts used by generated images. It runs as the `giveday` user. Compose starts the
application only after PostgreSQL passes its readiness check and stores uploaded files in
a persistent volume.

## Design choices

- **One application process:** deployment remains a single app and database; no separate
  frontend server or API gateway is needed.
- **PostgreSQL search:** text, geo-distance and slot-availability filters use PostgreSQL
  indexes and query operators, avoiding a second search service.
- **Explicit DTO mapping:** database rows do not flow directly to API responses, keeping
  contact details and internal moderation state under deliberate control.
- **Local media interface:** images are re-encoded and stored under generated names. The
  storage boundary can later support object storage if deployment needs change.
- **Scheduled work:** reminders, saved-search alerts and freshness checks run in process.
  A multi-replica deployment would need distributed scheduling or a lock service.
