# GiveDay

A UK-focused two-sided volunteering marketplace.

GiveDay exists to answer one question well:

> *Tell us where you are, when you're available, how many people you have, and what type
> of volunteering you want to do — and show us opportunities that actually fit.*

It also works in reverse. Individuals and workplace teams can publish **when, where and how
many** they are, and verified volunteering organisations can discover them and get in touch.

---

## Contents

- [What GiveDay does](#what-giveday-does)
- [Feature overview](#feature-overview)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Running with Docker](#running-with-docker)
- [Running with demo data](#running-with-demo-data)
- [Demo accounts](#demo-accounts)
- [Local development](#local-development)
- [Database and migrations](#database-and-migrations)
- [Tests](#tests)
- [Configuration](#configuration)
- [Security and production deployment](#security-and-production-deployment)
- [Roadmap](#roadmap)
- [Further documentation](#further-documentation)
- [License](#license)

---

## What GiveDay does

**Journey A — find volunteering.** Search approved opportunities by location and radius,
date range, time of day, team size, activity type, cause, cost, duration, indoor/outdoor,
physical level, accessibility, DBS and training requirements, parking and public transport.
Results appear as a list, on a map, or in a split view. Every opportunity has explicit
bookable **slots** with real capacity, so "is there space for three of us on the 14th?" is
answerable before you click into anything. Booking is request-based: you ask, the
organisation accepts or declines.

**Journey B — offer your time.** Publish an availability post describing your dates,
weekdays, times, group size, location, how far you will travel and what you want to do.
Once approved it becomes discoverable by verified organisations, who can invite you to a
specific opportunity. Your address is never published and your contact details are never
exposed by default.

Around those two journeys: internal messaging, in-app and email notifications, saved
searches with scheduled alerts, favourites, reviews that only completed bookings can
produce, organisation verification, content moderation with a full audit trail, reporting,
opportunity freshness reconfirmation, volunteering history, downloadable VTO confirmations
(PDF) and calendar files (`.ics`).

---

## Feature overview

Everything below is implemented and exercised by the test suites — see
[`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md) for the requirement-by-
requirement status and the commands used to verify it.

### Search and discovery

- **27 filters** across location and radius, date range, time of day, team size, activity
  type, cause, cost, duration, indoor/outdoor, physical level, accessibility, DBS and
  training requirements, parking and public transport — and **4 sorts**.
- **List, map and split views.** Map pins are clustered, so a city-wide search stays
  readable.
- **Saved searches** with scheduled daily alerts, and **favourites**.
- Search cards answer the practical questions — next date, remaining capacity on it,
  physical level, indoor/outdoor — without opening the listing.

### Slots, bookings and waiting lists

- Opportunities carry explicit **bookable slots with real capacity**, so "is there space
  for three of us on the 14th?" is answerable from search results.
- **Request-based booking**: the volunteer asks, the organisation accepts or declines.
- **Waiting lists** with time-limited offers — a freed place is offered to the next person
  in the queue and reclaimed automatically if they do not answer.
- Booking reminders before the date, and cancellation on both sides.
- A volunteer cannot hold two live bookings on the same date; enforced by a database
  constraint, not just a check.

### Offering time (the reverse marketplace)

- **Availability posts** describing dates, weekdays, times, group size, location and travel
  radius. Your address is never published and contact details are never exposed by default.
- Verified organisations discover those posts and send **invitations** to a specific
  opportunity, which expire after a configurable period.

### Organisations

- Self-service registration, **verification**, members with admin/member roles.
- Full opportunity lifecycle: draft, submit, publish, edit, archive.
- **Freshness reconfirmation** — an approved opportunity that is not reconfirmed within the
  configured window leaves public search rather than going stale in it.

### Trust, moderation and safety

- Moderation queues for opportunities, organisations and availability posts. Nothing is
  publicly visible before approval, and a material edit returns a listing to pending.
- A full **audit trail**: every privileged decision records actor, transition and reason.
- **Reporting** of listings, posts and users.
- **Reviews** that only a completed booking can produce.

### Communication and records

- Internal **messaging**, plus in-app and email notifications with per-user preferences.
- **Volunteering history**, downloadable **VTO confirmations (PDF)** and calendar files
  (`.ics`).
- **Download my data** export, and account deletion that anonymises while preserving
  booking and audit integrity.

### Quality bar

- 206 backend tests, 66 frontend unit tests, 47 end-to-end tests, and an accessibility
  suite (axe, WCAG 2.0/2.1 A + AA) with no serious or critical violations.
- Checked at 390px, 820px and 1440px: no page scrolls sideways and no element escapes the
  viewport.

---

## Architecture

```
Browser ──HTTPS──► GiveDay application container ──JDBC──► PostgreSQL 16
                   ├── React SPA (served as static resources)
                   ├── REST API  (/api/**)
                   ├── Media     (/api/media/**, persistent volume)
                   └── Health    (/actuator/health)
```

- **Backend** — Java 21, Spring Boot 3.3.5, Spring MVC, Spring Security, Spring Data JPA /
  Hibernate, Bean Validation, Flyway, springdoc OpenAPI.
- **Frontend** — React 18, TypeScript, Vite, React Router, TanStack Query, React Hook Form,
  Zod, Tailwind CSS, React Leaflet (OpenStreetMap tiles), date-fns.
- **Database** — PostgreSQL 16. Flyway owns the schema; Hibernate runs with
  `ddl-auto=validate` and never generates DDL.
- **Deployment** — the React build is compiled during the Docker build and served by Spring
  Boot, so production is **one application container plus one database container**. Same
  origin means session cookies need no cross-site relaxation.

There are deliberately **no** microservices, and no Redis, Kafka, Elasticsearch or
Kubernetes. Search uses PostgreSQL full-text indexing and Haversine distance over plain
numeric coordinate columns — no PostGIS.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for detail.

---

## Prerequisites

**To run the application:** Docker with Compose v2. Nothing else.

**To develop locally:** JDK 21, Maven 3.9+, Node.js 20+, and a PostgreSQL 16 instance
(the Compose file can provide one).

---

## Running with Docker

From the repository root:

```bash
cp .env.example .env     # a ready-to-use .env is already committed for local runs
docker compose up --build
```

The application is then at **http://localhost:8080**.

- API documentation: http://localhost:8080/swagger-ui.html
- Health: http://localhost:8080/actuator/health

The `app` container waits for PostgreSQL's healthcheck to pass before starting — there is
no sleep-based startup ordering.

To stop and discard all data:

```bash
docker compose down -v
```

---

## Running with demo data

Demo data is **disabled by default**. There are two supported ways to enable it, and the
application understands both.

### Environment variable (easiest with Compose)

```bash
CREATE_WITH_DUMMY_DATA=true docker compose up --build
```

### Bare command-line flag

The Java application itself understands `--create-with-dummy-data`:

```bash
docker compose up -d postgres
docker compose run --rm --service-ports app --create-with-dummy-data
```

or, running the jar directly:

```bash
java -jar backend/target/giveday-1.0.0.jar --create-with-dummy-data
```

Convenience wrappers are provided:

```bash
./docker/run-with-demo-data.sh        # macOS / Linux
.\docker\run-with-demo-data.ps1       # Windows PowerShell
```

### What it creates

Roughly 25 organisations, 40 organisation users, 40 volunteers, 60–100 opportunities across
UK cities, 200+ future slots plus historic completed ones, availability posts, bookings in
every status, waitlist entries, invitations, conversations and messages, reviews,
favourites, saved searches, notifications, reports, and a spread of pending moderation items
so every admin queue has something in it.

Dates are generated relative to the current date, so the dataset stays useful whenever you
start it. Generation uses a fixed random seed, so it is reproducible.

### Idempotency and safety

- Seeding records itself in the `app_seed_run` table. **Running with the flag again does not
  duplicate anything.** The marker row is written in the same transaction as the data, so a
  partial failure leaves no false "already seeded" marker.
- Demo mode **refuses to run under a production profile** unless
  `ALLOW_DUMMY_DATA_IN_PRODUCTION=true` is also set. That override is never on by default.
- A large, obvious warning banner is logged whenever demo mode is active.

---

## Demo accounts

> **These accounts only exist when the application is started with demo data.**
> They are local development credentials, published deliberately so the demo can be used
> immediately. **They are not production credentials and must never exist in a real
> deployment.**

| Role | Email | Password |
|---|---|---|
| Platform administrator | `admin@giveday.local` | `DemoAdmin123!` |
| Volunteer | `volunteer@giveday.local` | `DemoVolunteer123!` |
| Organisation administrator | `organisation@giveday.local` | `DemoOrganisation123!` |

Every other generated demo user shares the password `DemoPassword123!`.

### Suggested tour

1. Sign in as the **volunteer**, search for opportunities near Manchester for a team of 3,
   switch to split view, open one, and request a booking.
2. Sign in as the **organisation administrator**, find that request under *Booking
   requests*, accept it, and watch the slot's remaining capacity change.
3. Sign in as the **administrator**, open the moderation queues, and approve a pending
   opportunity — then find it in public search.
4. Register a fresh account, follow *Register your organisation* to `/org/new`, create one,
   and watch the organisation area appear in the navigation.

---

## Local development

Run the database on its own:

```bash
docker compose up -d postgres
```

### Backend

```bash
cd backend
mvn spring-boot:run
```

Serves the API on `http://localhost:8080`.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Serves the UI on `http://localhost:5173`, proxying `/api` and `/actuator` to port 8080.

When running the frontend on its own port, set the allowed development origin so that
cookies and CSRF work:

```
FRONTEND_DEV_ORIGIN=http://localhost:5173
```

Production is same-origin and needs no CORS configuration at all.

### Local email

A [Mailpit](https://mailpit.axllent.org/) container is available under the `dev` profile:

```bash
docker compose --profile dev up -d mailpit
```

SMTP on port 1025, web inbox at http://localhost:8025. The default SMTP settings already
point at it.

---

## Database and migrations

Flyway is the **only** authority for schema changes.

```
backend/src/main/resources/db/migration/
  V1__initial_schema.sql     47 tables, constraints and indexes
  V2__reference_data.sql     activity types, causes, physical levels, report reasons
  V3__search_indexes.sql     full-text and search-path indexes
  V4__booking_duplicate_guard.sql   one live booking per volunteer per date
  V5__role_moderation_actions.sql   role changes on the moderation audit trail
  V6__waitlist_promotion.sql        when a freed place was offered, for the reclaim job
```

Rules:

- Migrations run automatically on startup and must succeed against a **completely empty**
  database.
- **Committed migrations are immutable.** To change the schema, add a new
  `V<n>__description.sql`. Checksum validation stays enabled.
- Hibernate then validates the mapping against the migrated schema
  (`spring.jpa.hibernate.ddl-auto=validate`). A mismatch fails startup and fails the build.
- Demo data is **not** a migration — it is generated by the seed service at runtime.

Reference data (activity types, causes, physical levels, report reasons) *is* delivered by
migration, because the application depends on those rows existing.

---

## Tests

All commands are run from the repository root unless stated otherwise.

```bash
# Backend unit + integration tests (integration tests use Testcontainers,
# so Docker must be running)
cd backend && mvn test

# Backend production build
cd backend && mvn -B package

# Frontend type check, lint, formatting, tests and production build
cd frontend && npx tsc --noEmit
cd frontend && npx eslint .
cd frontend && npm run format:check
cd frontend && npm run test -- --run
cd frontend && npm run build

# End-to-end tests (Playwright) — requires the application to be running
cd e2e && npm install && npx playwright install --with-deps
cd e2e && npm run typecheck
cd e2e && npm test
```

All of the above also run on every push through `.github/workflows/ci.yml`.

Integration tests run against **real PostgreSQL 16 via Testcontainers**, not H2, because
PostgreSQL is the production database and the schema relies on PostgreSQL features.

#### Using an already-running PostgreSQL instead of Testcontainers

Some Docker-on-Windows setups do not expose a daemon endpoint that Testcontainers can
discover. If that affects you, point the suite at a PostgreSQL server you start yourself:

```bash
docker run -d --name giveday-pg-test \
  -e POSTGRES_USER=giveday -e POSTGRES_PASSWORD=giveday -e POSTGRES_DB=giveday_test \
  -p 55432:5432 postgres:16-alpine

GIVEDAY_TEST_DB_URL=jdbc:postgresql://localhost:55432/postgres \
GIVEDAY_TEST_DB_USERNAME=giveday \
GIVEDAY_TEST_DB_PASSWORD=giveday \
mvn test
```

The harness creates a uniquely named, empty database on that server for the run and drops
it afterwards, so each run still starts from nothing and Flyway still builds the whole
schema. Unset `GIVEDAY_TEST_DB_URL` to go back to Testcontainers.

### What the suites cover

| Suite | Size | What it is for |
|---|---|---|
| Backend (`mvn test`) | 200 tests | Business rules against real PostgreSQL. Includes three concurrency tests with real threads — a slot cannot be overbooked, one volunteer cannot end up with two live bookings on a date, and competing waitlist promotions never exceed the freed capacity — an IDOR sweep across every user-scoped resource, an organisation role matrix, and hardening tests proving rate limiting returns a real 429 and that security headers are present |
| Frontend (`vitest`) | 13 files, 66 tests | Components, pages, form schemas and server-error mapping in isolation |
| End-to-end (`playwright`) | 47 tests | Eight user journeys through the browser — including registration with a real email round-trip, organisation verification and leaving a review — plus accessibility (axe), responsive layout at three breakpoints, and an API contract suite |

The end-to-end suite is designed to be **run repeatedly against the same database**: each
flow creates what it acts on and cleans up after itself, so it never depends on state an
earlier run consumed.

Two flows need a little more than that:

- **Flow 6** registers through the browser and then reads the real message from **Mailpit**,
  the SMTP catcher under the compose `dev` profile. Start it with
  `docker compose --profile dev up -d mailpit`; without it the flow skips and says so.
  Registration is limited to five an hour per address by design, and registering is this
  flow's subject, so it is the one test that cannot run indefinitely without a pause — it
  reports that plainly rather than failing as though the application were broken.
- Every other flow reuses an account remembered in `e2e/.auth/`, so a normal run costs one
  registration at most.

---

## Configuration

Every setting is supplied by environment variable. See [`.env.example`](.env.example) for
the complete, commented list. The most important:

| Variable | Default | Purpose |
|---|---|---|
| `DB_HOST` / `DB_PORT` / `DB_NAME` | `localhost` / `5432` / `giveday` | Database location |
| `DB_USERNAME` / `DB_PASSWORD` | `giveday` / `giveday` | Database credentials |
| `APP_URL` | `http://localhost:8080` | Absolute URL used in emails and `.ics` files |
| `SERVER_PORT` | `8080` | HTTP port |
| `SESSION_TIMEOUT` | `12h` | Session expiry |
| `COOKIE_SECURE` | `false` | **Set `true` in production** |
| `UPLOAD_DIR` | `./data/uploads` | Where media is written |
| `MAX_UPLOAD_SIZE` | `8MB` | Per-file upload limit |
| `SMTP_HOST` / `SMTP_PORT` | `localhost` / `1025` | Outbound mail |
| `SMTP_USERNAME` / `SMTP_PASSWORD` | empty | Mail authentication |
| `EMAIL_FROM` | `no-reply@giveday.local` | Sender address |
| `BOOTSTRAP_ADMIN_EMAIL` | empty | First administrator (see below) |
| `BOOTSTRAP_ADMIN_PASSWORD` | empty | First administrator password |
| `CREATE_WITH_DUMMY_DATA` | `false` | Enable demo data |
| `ALLOW_DUMMY_DATA_IN_PRODUCTION` | `false` | Override the production safety check |
| `OPPORTUNITY_STALE_AFTER` | `P90D` | Freshness period before reconfirmation is required |
| `OPPORTUNITY_REMIND_BEFORE` | `P14D` | How far ahead of staleness to remind |
| `SAVED_SEARCH_CRON` | `0 0 7 * * *` | Saved-search alert schedule |
| `BOOKING_REMINDER_CRON` | `0 30 6 * * *` | Booking reminder schedule |
| `BOOKING_REMINDER_DAYS` | `7,1` | Reminder lead times in days |
| `WAITLIST_OFFER_TTL_HOURS` | `48` | How long a place offered from a waiting list is held before it passes to the next person |
| `WAITLIST_RECLAIM_CRON` | hourly | When unanswered waiting-list offers are reclaimed |
| `FRONTEND_DEV_ORIGIN` | empty | Extra allowed origin for local Vite development |
| `OPENAPI_ENABLED` | `true` (`false` under `prod`) | Expose Swagger UI and the OpenAPI document |
| `BCRYPT_STRENGTH` | `12` | Password hashing cost |
| `RATE_LIMIT_ENABLED` | `true` | Rate limiting on sensitive endpoints |

### Bootstrapping the first administrator

There is no default administrator account. On startup, if
`BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` are both set **and no platform
administrator exists yet**, that account is created once.

```bash
BOOTSTRAP_ADMIN_EMAIL=you@example.com \
BOOTSTRAP_ADMIN_PASSWORD='a-long-random-password' \
docker compose up
```

It is never recreated or overwritten on later startups, and the password is never logged.
Remove the variables once the account exists.

---

## Security and production deployment

Implemented, not merely documented:

- **Authentication** — server-side sessions with an `HttpOnly`, `SameSite=Lax` cookie.
  No JWT, and nothing sensitive in `localStorage`. Session id rotates on login.
- **Passwords** — BCrypt (cost 12 by default).
- **CSRF** — required for every authenticated mutating request; the SPA echoes the
  `XSRF-TOKEN` cookie in the `X-XSRF-TOKEN` header.
- **Authorisation** — enforced server side on every endpoint, including object-level checks
  so organisation- and user-scoped resources cannot be reached by guessing an id.
- **Validation** — Bean Validation on every writable API; frontend validation is for UX only.
- **SQL injection** — only parameterised queries and JPA APIs.
- **XSS** — user content is treated as plain text; no arbitrary HTML is accepted or rendered.
- **Rate limiting** — on login, registration, password reset, messaging and reporting.
- **Uploads** — format determined by inspecting magic bytes, not the filename; every image
  re-encoded to strip metadata; generated filenames; size, dimension and per-entity limits;
  moderation before public display.
- **Errors** — RFC 9457 problem responses. No stack traces, SQL, secrets or filesystem paths
  reach a client.
- **Audit** — every privileged moderation decision is recorded with actor, transition and
  reason.
- **Privacy** — coarse volunteer locations only, contact details never exposed by default,
  account deletion anonymises while preserving booking and audit integrity, and a
  "download my data" export.

### Production checklist

1. Set `SPRING_PROFILES_ACTIVE=prod`.
2. Set `COOKIE_SECURE=true` and terminate TLS in front of the application.
3. Set a strong `DB_PASSWORD`.
4. Set `APP_URL` to the real public URL.
5. Configure real SMTP.
6. Leave `CREATE_WITH_DUMMY_DATA` and `ALLOW_DUMMY_DATA_IN_PRODUCTION` unset.
7. Bootstrap an administrator once, then remove the bootstrap variables.
8. Consider `OPENAPI_ENABLED=false` (already the default under `prod`).
9. Back up the `giveday-postgres-data` and `giveday-uploads` volumes.

No secrets are committed to this repository. `.env` is git-ignored.

---

## Roadmap

V1 is feature-complete against its specification and has no known open defects. What
follows is where the project goes next. **These are intentions, not commitments**, and they
are ordered by how clearly the need is established.

### Near term — building on what is already there

- **Organisation analytics.** Organisations can see their bookings but not their trends:
  fill rates per opportunity, no-show rates, volunteer return rate.
- **Recurring opportunities.** Slots are created individually today. A weekly or monthly
  recurrence rule would remove most of the repetitive work for organisations that run the
  same session all year.
- **Richer volunteer profiles** — skills, interests and past experience that feed into
  both search ranking and the invitations organisations send.
- **Bulk slot management** for organisations running many dates at once.
- **Public organisation pages** that are worth linking to from outside GiveDay.

### Architectural extension points, when the need is real

Each of these is a seam that already exists in the code, so adopting one is an additive
change rather than a rearchitecture. See
[`docs/ARCHITECTURE.md` §10](docs/ARCHITECTURE.md) for the full reasoning.

| Extension | The seam it plugs into | What would trigger it |
|---|---|---|
| **SSO / OAuth2** for employer and enterprise identity | `SecurityConfig`'s `UserDetailsService`, and Spring Security's provider abstraction | Corporate volunteering customers who will not manage a second password |
| **External object storage** (S3 or equivalent) | The `com.giveday.storage.MediaStorage` interface | Media volume outgrowing a single container volume, or a need for CDN delivery |
| **Horizontal scaling of the application** | The in-process `@Scheduled` jobs would need a distributed lock or a dedicated scheduler — this is the first thing that breaks with more than one replica | Sustained load that a single container cannot serve |
| **A cache layer** | The service layer | A measured read bottleneck that indexing cannot fix |
| **A dedicated search engine** | `OpportunitySearchRepository` | Search requirements that PostgreSQL full-text indexing genuinely cannot express |

### Deliberately not planned

Microservices, Kafka, Kubernetes and PostGIS are all out of scope by design, not by
omission. A single application container and a database match the size of the problem, and
every one of them would add operational cost before there is a benefit to collect.
[`docs/ARCHITECTURE.md` §10](docs/ARCHITECTURE.md) records that reasoning in full.

---

## Further documentation

| Document | Contents |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Components, layering, request flow, design decisions |
| [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md) | Every entity, its relationships and state machines, with ER diagrams |
| [`docs/API.md`](docs/API.md) | REST API overview and conventions |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Threat model and the controls implemented |
| [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) | Delivery checklist |
| [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md) | Final requirement-by-requirement status and verification commands |
| [`docs/ASSUMPTIONS.md`](docs/ASSUMPTIONS.md) | Decisions taken where the specification left a detail open |
| [`docs/AGENT_CONVENTIONS.md`](docs/AGENT_CONVENTIONS.md) | Engineering conventions every contributor follows |

---

## License

Released under the [MIT License](LICENSE).
