# GiveDay

GiveDay is a volunteering marketplace for people, organisations and community groups. It
includes opportunity search and bookings, organisation management, messaging, moderation,
email notifications, calendars and downloadable booking confirmations.

## Stack

- React 18, TypeScript and Vite frontend.
- Node.js 24, TypeScript and Express 5 API, scheduler and single origin SPA host.
- PostgreSQL 16. Versioned SQL migrations are stored in `backend/db/migration` and recorded
  in Flyway's `flyway_schema_history` table for compatibility with existing installations.
- Docker Compose runs the application and PostgreSQL. The runtime image runs as an
  unprivileged user.

## Start the application

Copy `.env.example` to `.env`, then run:

```bash
docker compose up --build
```

The app is available at <http://localhost:8080>, API documentation at
<http://localhost:8080/swagger-ui.html>, and health at <http://localhost:8080/actuator/health>.
The app waits for PostgreSQL readiness and applies migrations on startup.

To seed the local database with demo accounts and sample opportunities:

```bash
CREATE_WITH_DUMMY_DATA=true docker compose up --build
```

Demo data is off by default. It is deterministic and idempotent. The local demo accounts
are for development only; never enable demo data in a production deployment.

| Role | Email | Password |
|---|---|---|
| Platform administrator | `admin@giveday.local` | `DemoAdmin123!` |
| Volunteer | `volunteer@giveday.local` | `DemoVolunteer123!` |
| Organisation administrator | `organisation@giveday.local` | `DemoOrganisation123!` |

Other generated accounts use `DemoPassword123!`.

Mailpit is available for local email inspection:

```bash
docker compose --profile dev up -d mailpit
```

Its inbox is at <http://localhost:8025>.

## Develop locally

Start PostgreSQL with `docker compose up -d postgres`. For the API, install packages and
start the TypeScript watcher:

```bash
cd backend
npm ci
npm run dev
```

For the frontend, in another terminal:

```bash
cd frontend
npm ci
npm run dev
```

The Vite server runs at <http://localhost:5173> and proxies API requests to port 8080.
Set `FRONTEND_DEV_ORIGIN=http://localhost:5173` when developing across those ports so
same-site cookie and CSRF checks accept the frontend origin.

## Build and tests

The production backend build packages the compiled frontend in `backend/public`:

```bash
cd frontend && npm ci && npm run build
cd ../backend && npm ci && npm run build
```

Backend integration tests use real PostgreSQL 16 and create a temporary database for each
run. Start PostgreSQL and set its administrative connection URL:

```powershell
$env:GIVEDAY_TEST_DB_URL = 'postgres://giveday:giveday@localhost:55432/postgres'
cd backend
npm ci
npx vitest run
```

On macOS or Linux, set `GIVEDAY_TEST_DB_URL` in the shell before running `npx vitest run`.
The database role must be able to create and drop databases. If using a different host or
port, change the URL accordingly.

Frontend checks:

```bash
cd frontend
npm ci
npx tsc --noEmit
npx vitest run
npm run build
```

Browser tests run against the full stack with demo data enabled:

```bash
CREATE_WITH_DUMMY_DATA=true docker compose up --build -d
cd e2e
npm ci
npx playwright install chromium
npx playwright test
```

To run the email verification flow as well, start Mailpit with the `dev` profile. CI runs
backend integration tests, frontend checks, a Docker build and the Playwright suite.

## Database migrations

Migrations are immutable after release. Add a new `V<n>__description.sql` under
`backend/db/migration` for schema changes. The Node migration runner uses Flyway-compatible
line-based CRC32 checksums and continues an existing Java installation's history, while
also checking for altered or missing migrations before changing the schema. The migration
files are shared with the Java version, so a database does not need to be recreated for the
backend swap.

## Configuration

All settings come from environment variables. `.env.example` documents the available
settings, including database access, sessions, uploads, mail, rate limits, trusted proxies,
demo data, schedules and bootstrap administrator creation. Set `COOKIE_SECURE=true` behind
HTTPS and use strong database and administrator credentials in production.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Data model](docs/DATA_MODEL.md)
- [API](docs/API.md)
- [Security](docs/SECURITY.md)
- [Implementation status](docs/IMPLEMENTATION_STATUS.md)
- [Assumptions](docs/ASSUMPTIONS.md)
- [Engineering conventions](docs/AGENT_CONVENTIONS.md)

## License

MIT. See [LICENSE](LICENSE).
