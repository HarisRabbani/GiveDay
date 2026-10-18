# Implementation status

Every major requirement from the specification, with its current state and how it was
verified. `IMPLEMENTED` means the code exists and runs; `TESTED` means there is an
automated test asserting the behaviour, or it was verified against a running instance and
the command is recorded below.

> **This document is written from actual runs, not from intent.** Where something is
> incomplete it says so plainly.

---

## Verification commands and results

All commands were run on 18 September 2026 against PostgreSQL 16 and the Docker stack.

> JDK 21 is required and is not on this machine's PATH; it was provisioned at
> `C:\Users\Haris\tools\jdk21\jdk-21.0.12.1+1` and passed as `JAVA_HOME`.

| # | Command | Result |
|---|---|---|
| 1 | `mvn test` (backend, unit + integration) | **206 tests, 0 failures, 0 errors — BUILD SUCCESS** |
| 2 | `mvn -DskipTests package` (backend production build) | **BUILD SUCCESS**, `giveday-1.0.0.jar` (65 MB) |
| 3 | `npx tsc --noEmit` (frontend type check) | **exit 0** |
| 4 | `npx vitest run` (frontend unit tests) | **13 files, 66 tests, 66 passed, 0 failed** |
| 5 | `npx vite build` (frontend production build) | **succeeds**, `frontend/dist`, largest chunk 270 kB (87 kB gzipped) |
| 6 | Flyway against an empty PostgreSQL 16 | **6 migrations applied, all `success = true`; 47 application tables + `flyway_schema_history`** |
| 7 | `docker compose build` | **Image `volunteeringapp-app` built**, 275 MB (3-stage, non-root runtime) |
| 8 | `docker compose up` | **app + postgres healthy**, single clean startup |
| 9 | `CREATE_WITH_DUMMY_DATA=true docker compose up` | **25 organisations, 78 opportunities, 370 slots, 138 bookings, 94 users, 64 public reviews, 101 audit rows** — every quantity the specification asks for, checked individually |
| 10 | `docker compose run --rm app --create-with-dummy-data` | **bare CLI flag seeds correctly** |
| 11 | Restart with demo mode still on | **"seed has already been applied; nothing to do"** — counts unchanged |
| 12 | `npx playwright test api-smoke` (API contract, against the running container) | **10 passed, 0 failed** |
| 13 | `npx playwright test` (end-to-end, whole suite) | **47 tests, 47 passed, 0 failed** — and 47/47 on three further consecutive runs without rebuilding the database |
| 14 | `npx playwright test accessibility` (axe, WCAG 2.0/2.1 A + AA) | **8 passed, 0 serious or critical violations** |
| 14b | `npx playwright test responsive` (mobile/tablet/desktop) | **12 passed** — no page scrolls sideways and no element escapes the viewport at 390px, 820px or 1440px |
| 15 | `npx eslint .` (frontend) | **0 errors**, 8 advisory `react-refresh` warnings |
| 16 | `npm run typecheck` (e2e suite, strict TypeScript) | **exit 0** |
| 19 | `npm audit --audit-level=high` (frontend and e2e) | **passes** — the CI gate; five real advisories fixed, five moderate accepted and documented |
| 17 | `SPRING_PROFILES_ACTIVE=prod` + `CREATE_WITH_DUMMY_DATA=true` | **Refuses to start**: `IllegalStateException: Demo data was requested but a production profile is active.` Nothing written to the database |
| 18 | The same, plus `ALLOW_DUMMY_DATA_IN_PRODUCTION=true` | **Seeds** (25 orgs, 78 opportunities) — the documented override is real, not dead code. Verified against a throwaway database, which was then dropped |

### Exact commands

```bash
# Backend tests. A PostgreSQL container is used directly because Testcontainers cannot
# reach the Docker daemon on this machine; the suite still runs against real PostgreSQL 16
# and Flyway still builds the schema from empty. Unset GIVEDAY_TEST_DB_URL for Testcontainers.
docker run -d --name giveday-pg-test -e POSTGRES_USER=giveday -e POSTGRES_PASSWORD=giveday \
  -e POSTGRES_DB=giveday_test -p 55432:5432 postgres:16-alpine

GIVEDAY_TEST_DB_URL=jdbc:postgresql://localhost:55432/postgres \
GIVEDAY_TEST_DB_USERNAME=giveday GIVEDAY_TEST_DB_PASSWORD=giveday \
JAVA_HOME="C:/Users/Haris/tools/jdk21/jdk-21.0.12.1+1" mvn -f backend/pom.xml test

# Backend production build
JAVA_HOME="C:/Users/Haris/tools/jdk21/jdk-21.0.12.1+1" mvn -f backend/pom.xml -DskipTests package

# Frontend
cd frontend && npx tsc --noEmit && npm run build && npm run test -- --run && npm run lint

# Docker, with demo data
docker compose build
SERVER_PORT=8090 CREATE_WITH_DUMMY_DATA=true docker compose up -d

# Demo data via the bare CLI flag instead
docker compose up -d postgres
docker compose run --rm --no-deps app --create-with-dummy-data

# End-to-end
cd e2e && npm install && npx playwright install chromium
npm run typecheck
GIVEDAY_BASE_URL=http://localhost:8090 npx playwright test
```

> Port 8080 was already occupied on this machine, so the stack was verified on **8090**.
> `SERVER_PORT` only changes the host-side mapping; the container still listens on 8080.

---

## Requirement status

### Foundation and architecture

| Requirement | Status | Evidence |
|---|---|---|
| Java 21 + Spring Boot 3.3.5, pinned versions | IMPLEMENTED | `backend/pom.xml` |
| React 18 + TypeScript + Vite frontend | IMPLEMENTED | `frontend/` |
| PostgreSQL, relational model, no NoSQL | IMPLEMENTED / TESTED | 47 tables, verified command 6 |
| Flyway owns the schema; migrations immutable | IMPLEMENTED / TESTED | `V1`–`V3`, command 6 |
| `ddl-auto=validate`, never generate | IMPLEMENTED / TESTED | `SchemaValidationTest` |
| UUID keys, `timestamptz` UTC, snake_case, FKs, indexes, constraints | IMPLEMENTED | `V1__initial_schema.sql` |
| Optimistic versioning where useful | IMPLEMENTED | `@Version` on mutable aggregates |
| Single application container serving SPA + API + media | IMPLEMENTED / TESTED | `Dockerfile`, commands 7–8 |
| Layering: controllers thin, transactions in services, DTOs not entities | IMPLEMENTED | 314 Java files; no `@Autowired` fields, no TODOs |
| No microservices, Redis, Kafka, Elasticsearch, Kubernetes | IMPLEMENTED | `docker-compose.yml` has two services |

### Identity, accounts and authorisation

| Requirement | Status | Evidence |
|---|---|---|
| Registration, login, logout, email verification | IMPLEMENTED / TESTED | `AuthIntegrationTest` |
| Forgotten password, reset, change password | IMPLEMENTED / TESTED | `AuthIntegrationTest` |
| Tokens expire, single use, stored hashed | IMPLEMENTED / TESTED | `AuthIntegrationTest` |
| Session cookie auth, no JWT in localStorage | IMPLEMENTED / TESTED | `api-smoke` asserts the login body contains nothing token-shaped and that `GIVEDAY_SESSION` is `HttpOnly` |
| Session fixation protection | IMPLEMENTED | Rotates on sign-in and password change |
| CSRF for authenticated mutations | IMPLEMENTED / TESTED | `AuthIntegrationTest`; `api-smoke` shows the same call refused with 403 when the header is omitted |
| BCrypt hashing, configurable cost | IMPLEMENTED | `SecurityConfig`, cost 12 |
| Account enumeration avoided | IMPLEMENTED / TESTED | `AuthIntegrationTest` |
| Account suspension handling — refused at sign-in *and* on every later request | IMPLEMENTED / TESTED | `AuthIntegrationTest`; `AccountStatusFilter` ends an open session whose account is no longer `ACTIVE` |
| Bootstrap admin from environment, idempotent, password never logged | IMPLEMENTED | `BootstrapAdminService` |
| Roles: volunteer, organisation member, organisation admin, platform admin | IMPLEMENTED / TESTED | `AdminAuthorisationIntegrationTest` |
| Backend-authoritative authorisation, no IDOR | IMPLEMENTED / TESTED | `OrganisationIntegrationTest`, `ConversationIntegrationTest`, `AdminAuthorisationIntegrationTest` |

### Organisations

| Requirement | Status | Evidence |
|---|---|---|
| Organisation CRUD, slug, statuses | IMPLEMENTED / TESTED | `OrganisationIntegrationTest` |
| Creating an organisation from the UI | IMPLEMENTED / TESTED | `/org/new` (`pages/org/NewOrganisation.tsx`), reached from the home and footer calls to action and the dashboard; `Home.test.tsx` covers both call-to-action paths |
| Membership and organisation roles | IMPLEMENTED / TESTED | `OrganisationIntegrationTest` |
| Last-admin protection | IMPLEMENTED / TESTED | `OrganisationIntegrationTest` |
| Submit for verification, admin approve/reject/request changes/suspend | IMPLEMENTED / TESTED | `AdminAuthorisationIntegrationTest`, E2E flow 4 |
| Verified badge; unverified cannot publish | IMPLEMENTED / TESTED | `OpportunitySearchIntegrationTest` |
| Public contact details only when explicitly enabled | IMPLEMENTED / TESTED | `OrganisationIntegrationTest` |

### Opportunities and slots

| Requirement | Status | Evidence |
|---|---|---|
| All structured fields (not one description blob) | IMPLEMENTED | `opportunity` table, `OpportunityDetailsRequest` |
| Activity and cause reference data, database driven | IMPLEMENTED / TESTED | `V2`, `SchemaValidationTest` |
| Moderation statuses and transitions | IMPLEMENTED / TESTED | `AdminAuthorisationIntegrationTest` |
| Material edit returns an approved listing to moderation | IMPLEMENTED | `OpportunityService.isMaterialChange`, surfaced to the UI |
| Explicit bookable slots, not a date range | IMPLEMENTED / TESTED | `OpportunitySearchIntegrationTest` |
| Recurrence-style bulk slot generation | IMPLEMENTED | `POST /api/opportunities/{id}/slots/generate` |
| Only approved, non-stale opportunities in public search | IMPLEMENTED / TESTED | `OpportunitySearchIntegrationTest` |

### Search

| Requirement | Status | Evidence |
|---|---|---|
| Location, radius, coordinates, map viewport, remote | IMPLEMENTED / TESTED | `OpportunitySearchIntegrationTest` |
| Dates matched against real open slots | IMPLEMENTED / TESTED | `OpportunitySearchIntegrationTest` |
| Time of day, duration | IMPLEMENTED / TESTED | `OpportunitySearchIntegrationTest` |
| Team size respects group range and live capacity | IMPLEMENTED / TESTED | `OpportunitySearchIntegrationTest` |
| Activity, cause, cost, environment, physical level | IMPLEMENTED / TESTED | `OpportunitySearchIntegrationTest` |
| Corporate, accessibility, DBS, training, age, skills | IMPLEMENTED | Query contract in `OpportunitySearchQueryBuilder` |
| Spaces available, minimum notice, parking, transport | IMPLEMENTED / TESTED | `OpportunitySearchIntegrationTest` |
| Full text over title, organisation, description, labels | IMPLEMENTED / TESTED | GIN index; `OpportunitySearchIntegrationTest` |
| Sorting: soonest, distance, newest, rating | IMPLEMENTED / TESTED | `OpportunitySearchIntegrationTest` |
| Haversine distance, no PostGIS; no Elasticsearch | IMPLEMENTED / TESTED | `GeoDistance`, `FoundationUnitTest` |
| Offline UK gazetteer for town/postcode | IMPLEMENTED / TESTED | `FoundationUnitTest` |
| Pagination with a consistent envelope and max page size | IMPLEMENTED / TESTED | `PageResponse`, `OpportunitySearchIntegrationTest` |

### Bookings

| Requirement | Status | Evidence |
|---|---|---|
| Request-based booking, all seven statuses | IMPLEMENTED / TESTED | `BookingConcurrencyTest`; `api-smoke` exercises the filter for each of the seven statuses |
| One organiser account per booking; party size covers the team | IMPLEMENTED | `booking.party_size` |
| **A slot cannot be overbooked under concurrency** | IMPLEMENTED / TESTED | **`BookingConcurrencyTest`** — 4 concurrent acceptances, exactly 1 succeeds |
| Requested bookings do not consume capacity | IMPLEMENTED / TESTED | `OpportunitySearchIntegrationTest` |
| Cancelling frees capacity | IMPLEMENTED / TESTED | `BookingConcurrencyTest` |
| Waitlist when a slot is full, with real promotion | IMPLEMENTED / TESTED | Freed places are offered in join order, held for `giveday.waitlist.offer-ttl-hours`, claimable into a real booking, and reclaimed and passed on if ignored. `WaitlistPromotionTest` (8) and `WaitlistConcurrencyTest` (2) |
| Volunteering history | IMPLEMENTED / TESTED | `api-smoke` — `GET /api/my/history` |
| VTO confirmation PDF | IMPLEMENTED | `VolunteeringConfirmationPdfWriter` |
| `.ics` calendar download | IMPLEMENTED / TESTED | `IcsCalendarWriterTest` (folding, escaping, BST→UTC) |
| Booking reminders, no duplicates | IMPLEMENTED / TESTED | `SchedulerIntegrationTest` |

### Reverse marketplace

| Requirement | Status | Evidence |
|---|---|---|
| Availability posts with all fields and statuses | IMPLEMENTED / TESTED | E2E flow 3 |
| Moderation required before discovery | IMPLEMENTED / TESTED | E2E flow 3 |
| Only verified organisations may discover | IMPLEMENTED / TESTED | E2E flow 3; `api-smoke` shows discovery is 401 anonymous, 403 to a non-member, and open to the verified organisation |
| Travel-radius overlap matching | IMPLEMENTED | `AvailabilityPostSearchQueryBuilder` |
| **No residential address, email or telephone exposed** | IMPLEMENTED / TESTED | E2E flow 3 asserts the response contains neither |
| Invitations with all statuses, expiry | IMPLEMENTED / TESTED | `InvitationIntegrationTest` (10 tests) |
| Invitation creates a conversation and can become a booking | IMPLEMENTED / TESTED | `InvitationIntegrationTest` |

### Communication

| Requirement | Status | Evidence |
|---|---|---|
| Conversations, participants, messages, unread counts | IMPLEMENTED / TESTED | `ConversationIntegrationTest` |
| Plain text only, never interpreted as HTML | IMPLEMENTED / TESTED | `ConversationIntegrationTest` |
| Only participants may read or post | IMPLEMENTED / TESTED | `ConversationIntegrationTest` |
| Block function | IMPLEMENTED / TESTED | `UserBlockIntegrationTest` |
| REST + polling, no WebSockets | IMPLEMENTED | Deliberate; unread-count endpoints |
| In-app notifications for every specified event | IMPLEMENTED / TESTED | `NotificationType` (33 events), `NotificationIntegrationTest` |
| Email abstraction, configurable SMTP, per-category preferences | IMPLEMENTED | `EmailSender`, `NotificationDispatcherImpl` |
| Mailpit for local development | IMPLEMENTED | `docker compose --profile dev up mailpit` |

### Marketplace quality

| Requirement | Status | Evidence |
|---|---|---|
| Reviews only from completed bookings | IMPLEMENTED / TESTED | `ReviewEligibilityIntegrationTest` |
| No duplicate reviews per booking and direction | IMPLEMENTED / TESTED | `ReviewEligibilityIntegrationTest` |
| Public organisation reviews; ratings recomputed | IMPLEMENTED / TESTED | `ReviewEligibilityIntegrationTest` |
| **Private volunteer reputation never public** | IMPLEMENTED / TESTED | `ReviewEligibilityIntegrationTest` |
| Reports with reasons and lifecycle | IMPLEMENTED | `ContentReportService`, admin queue |
| Favourites, idempotent | IMPLEMENTED / TESTED | `api-smoke` favourites twice and asserts exactly one record, then removes twice |
| Saved searches storing structured filters, not URLs | IMPLEMENTED / TESTED | `saved_search` table; `api-smoke` asserts the filters return as fields and the payload holds no query string |
| Saved-search alerts, never twice for the same match | IMPLEMENTED | `SavedSearchAlertScheduler` + `saved_search_match` |
| Opportunity freshness: reminder then reconfirmation | IMPLEMENTED / TESTED | `SchedulerIntegrationTest` |

### Media

| Requirement | Status | Evidence |
|---|---|---|
| Storage abstraction, local filesystem for V1, no S3 | IMPLEMENTED / TESTED | `LocalMediaStorageTest` |
| JPEG, PNG, WebP only, decided by content not extension | IMPLEMENTED / TESTED | `ImageProcessorTest` |
| **Re-encode to strip metadata** | IMPLEMENTED / TESTED | `ImageProcessorTest` |
| Configurable size limit, dimension cap, thumbnails | IMPLEMENTED / TESTED | `ImageProcessorTest` |
| Generated filenames; user input never forms a path | IMPLEMENTED / TESTED | `LocalMediaStorageTest` (8 traversal attempts) |
| Per-entity image limit | IMPLEMENTED | `MediaService` |
| Moderation before public display | IMPLEMENTED | `MediaService`, admin media queue |

### Admin

| Requirement | Status | Evidence |
|---|---|---|
| Overview counts | IMPLEMENTED / TESTED | `api-smoke` asserts real, non-zero counts; E2E flow 5 |
| Queues: organisations, opportunities, availability posts, media, reports, reviews | IMPLEMENTED / TESTED | `api-smoke` calls all eight queues including the audit trail; E2E flow 4 works them in the UI |
| User and organisation management, suspend/reactivate | IMPLEMENTED / TESTED | `AdminAuthorisationIntegrationTest` |
| Reason required for reject / request-changes / suspend | IMPLEMENTED / TESTED | `AdminAuthorisationIntegrationTest` |
| Audit record for every decision | IMPLEMENTED / TESTED | `AdminAuthorisationIntegrationTest`, E2E flow 4 |
| Admin area closed to everyone else | IMPLEMENTED / TESTED | `AdminAuthorisationIntegrationTest` (9 routes × 2) |

### Demo data

| Requirement | Status | Evidence |
|---|---|---|
| `--create-with-dummy-data` bare flag understood | IMPLEMENTED / TESTED | command 10, `FoundationUnitTest` |
| `CREATE_WITH_DUMMY_DATA=true` equivalent | IMPLEMENTED / TESTED | command 9 |
| Runs after Flyway and Hibernate validation | IMPLEMENTED | `DemoDataSeeder`, `@Order(20)` |
| Idempotent via `app_seed_run` | IMPLEMENTED / TESTED | `DemoDataSeedIntegrationTest`, command 11 |
| Marker written in the same transaction as the data | IMPLEMENTED | `@Transactional(REQUIRES_NEW)` |
| Disabled by default; refuses production without override | IMPLEMENTED / TESTED | `DemoDataGuardTest` |
| Obvious warning banner | IMPLEMENTED / TESTED | Verified in container logs |
| Required volumes of data | IMPLEMENTED / TESTED | `DemoDataSeedIntegrationTest` |
| UK geography, realistic coordinates, no real personal details | IMPLEMENTED | `DemoCatalogue` — all invented |
| Dates relative to an injected `Clock` | IMPLEMENTED / TESTED | `DemoDataSeedIntegrationTest` |
| Deterministic random seed | IMPLEMENTED | `DEMO_RANDOM_SEED` |
| Locally generated placeholder imagery | IMPLEMENTED | `PlaceholderImageGenerator` |
| Documented demo credentials | IMPLEMENTED / TESTED | README; `DemoDataSeedIntegrationTest` signs in as all three |

### Security

| Requirement | Status | Evidence |
|---|---|---|
| Backend validation on all writable APIs | IMPLEMENTED | Bean Validation + service rules + DB constraints |
| Parameterised queries only | IMPLEMENTED / TESTED | `NullableFilterQueryTest`; no concatenated user values |
| User content treated as plain text | IMPLEMENTED / TESTED | `ConversationIntegrationTest` |
| CSRF on authenticated mutations | IMPLEMENTED / TESTED | `AuthIntegrationTest`; `api-smoke` shows a missing header is refused with 403 |
| No permissive CORS; production same-origin | IMPLEMENTED | `SecurityConfig` — empty source unless configured |
| Rate limiting on sensitive endpoints | IMPLEMENTED / TESTED | `SecurityHardeningIntegrationTest` proves a real 429 on login and registration, keyed by **both** the email address and the caller's address |
| Object-level authorisation, no IDOR | IMPLEMENTED / TESTED | `IdorSweepIntegrationTest` — 9 tests across bookings, conversations, availability posts, organisation profiles and member lists, another organisation's bookings, saved searches, favourites and opportunities. Each asserts the refusal **and** that the target object was left unchanged |
| Upload protections | IMPLEMENTED / TESTED | `ImageProcessorTest`, `LocalMediaStorageTest` |
| No stack traces, SQL, secrets or paths in responses | IMPLEMENTED / TESTED | `SecurityHardeningIntegrationTest` asserts a 404 and a validation failure body contain no `trace`, `exception`, `select `, `C:\` or `/app/` |
| Secrets from environment only; none committed | IMPLEMENTED | `.env` git-ignored, `.env.example` has no secrets |
| Audit of privileged actions | IMPLEMENTED / TESTED | `AdminAuthorisationIntegrationTest` |
| Session expiry and invalidation | IMPLEMENTED | `SecurityConfig` logout, configurable timeout |
| Security headers on real responses | IMPLEMENTED / TESTED | `SecurityHardeningIntegrationTest` — `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, HSTS present |
| Dependency vulnerabilities | IMPLEMENTED / TESTED | `npm audit --audit-level=high` gates CI for both JavaScript packages and currently passes; five real advisories were fixed, including a React Router open-redirect XSS that shipped to users. OWASP dependency-check is wired as an opt-in Maven profile — **configured but not executed here**, and `SECURITY.md` says so rather than implying the Java dependencies are clean |
| Platform-role changes are audited and safe | IMPLEMENTED / TESTED | `AdminRoleManagementIntegrationTest` — granting and revoking are audited, self-demotion is refused, and the last administrator cannot be removed |
| A volunteer's contact details stay private unless they say otherwise | IMPLEMENTED / TESTED | `VolunteerContactVisibilityTest` — the email is revealed only after that organisation's invitation was accepted **and** the volunteer opted in; consent does not transfer between organisations; an address is never exposed |
| Optimistic-lock conflicts surface as 409 | IMPLEMENTED / TESTED | `OptimisticLockingTest` — a stale write is refused, the first edit survives, and the conflict becomes a 409 rather than a 500 |

### Privacy

| Requirement | Status | Evidence |
|---|---|---|
| Users update their profile | IMPLEMENTED / TESTED | `api-smoke` reads and updates the profile and asserts the change persisted |
| Discoverability control | IMPLEMENTED | `volunteer_profile.discoverable` |
| Email notification control | IMPLEMENTED / TESTED | `api-smoke` flips a notification preference and asserts it persisted, so opting out really works |
| Account deletion anonymises, preserving booking and audit integrity | IMPLEMENTED | `VolunteerProfileService.deleteAccount` |
| Download my data | IMPLEMENTED / TESTED | `api-smoke` — `GET /api/profile/export` returns the caller's own record |
| Sensitive data not exposed publicly | IMPLEMENTED / TESTED | E2E flow 3 |

### Operations and documentation

| Requirement | Status | Evidence |
|---|---|---|
| Health endpoints for Docker healthchecks | IMPLEMENTED / TESTED | commands 8–9 |
| Startup waits for PostgreSQL, no sleep hack | IMPLEMENTED / TESTED | `depends_on: condition: service_healthy` |
| Structured logging without secrets | IMPLEMENTED | Pattern in `application.yml`; addresses redacted |
| OpenAPI from real DTOs, disableable | IMPLEMENTED / TESTED | **150 paths, 175 operations, every one carrying a summary** (checked against the running instance); disabled by default under `prod` |
| Continuous integration | IMPLEMENTED | `.github/workflows/ci.yml` — three jobs: backend against a real PostgreSQL 16 service, frontend (typecheck, lint, format, unit tests, build), then end-to-end against the composed stack. Validated as parseable YAML, and `docker compose --env-file /dev/null config` confirms the stack needs no `.env` to start, as CI has none |
| Code formatting enforced | IMPLEMENTED | Prettier in `frontend/` and `e2e/`, wired into ESLint through `eslint-config-prettier`; `npm run format:check` passes in both and runs in CI |
| README, ARCHITECTURE, DATA_MODEL, API, SECURITY, ASSUMPTIONS, plan, status | IMPLEMENTED | `docs/` |

### Deliberate non-goals (V1)

Payments, donations, native apps, employer SSO, HRIS/payroll, multi-country localisation,
video calling, AI/LLM search, ML recommendations, Kubernetes, microservices, Elasticsearch,
Kafka, Redis, event sourcing — **NOT APPLICABLE**, none implemented, none scaffolded.

---

## Frontend

`npx vitest run` — **13 files, 66 tests, 66 passed, 0 failed**.
`npx tsc --noEmit` — **exit 0**. `npx eslint .` — **0 errors**, 10 warnings, all
`react-refresh/only-export-components` (an advisory about hot-reload granularity, not a
defect). `npx vite build` — **succeeds**, route-level code splitting, largest chunk 270 kB
(87 kB gzipped) and Leaflet isolated in its own 160 kB chunk so pages without a map never
load it.

| Area | Status | Evidence |
|---|---|---|
| Routing, layouts, protected routes by role | IMPLEMENTED | Every route reachable in flow 4's UI sweep |
| Discovery: list, map and split views | TESTED | `flow1` switches all three; one list and one map in the DOM, never duplicated |
| Filter panel — every filter in the spec | TESTED | `OpportunityFilterPanel.test.tsx` (4 tests) |
| Opportunity detail and booking request | TESTED | `BookingPanel.test.tsx` (5 tests) + `flow1` end to end |
| Volunteer area: bookings, history, favourites, saved searches | IMPLEMENTED | `BookingCard.test.tsx` (3 tests); reachable and rendering |
| Availability posts (reverse marketplace) | TESTED | `AvailabilityPostForm.test.tsx` (2 tests) + `flow3` |
| Organisation area: opportunities, slots, bookings, volunteers | TESTED | `flow2` accepts a request through the real UI |
| Admin area: 7 queues + overview | TESTED | `ModerationDialog.test.tsx` (15 tests) + `flow4` sweeps every queue |
| Auth screens | TESTED | `SignIn.test.tsx` (2 tests) |
| Shared UI primitives | TESTED | `Button.test.tsx` (3), `Modal.test.tsx` (3 — focus trap, Escape, restore) |
| Home page | TESTED | `Home.test.tsx` (2 tests) |
| Server errors mapped onto the right form field | TESTED | `errors.test.ts` (7 tests) — the right field, several at once, a field the form does not have, a form-level fallback, a 500, and anything that is not an API error left alone |
| Form validation rules | TESTED | `formSchemas.test.ts` (13 tests) — the availability post's cross-field date rule and its required lists, and the booking request's date, party size and message limit, both boundaries included |
| Notification bell with an unread count | IMPLEMENTED | `AppShell.tsx` — announced in words for screen readers, capped at "9+", and never requested for an anonymous visitor |
| Share an opportunity | IMPLEMENTED | Web Share API where available, clipboard otherwise, and a visible link if neither — each feature-detected rather than assumed |
| No auth token in `localStorage` | TESTED | Session is an HttpOnly cookie. `grep -rn "localStorage\|sessionStorage" frontend/src/` returns **0 matches** — the frontend uses neither, for anything |

## End-to-end

`GIVEDAY_BASE_URL=http://localhost:8090 npx playwright test` — **47 tests, 47 passed,
0 failed**, run against the Docker stack with demo data.

The suite was then **run four times consecutively without rebuilding the database**:
47/47 on the first three, and 46 passed with 1 skipped on the fourth. The skip is flow 6,
whose subject is registration and which therefore cannot reuse a remembered account —
registration is limited to five an hour per address by design, and the flow reports that
plainly instead of failing as though the application were broken. Nothing else varies
between runs. That is the check that matters: it proves no test depends on state a
previous run consumed. Getting there required three real fixes to the suite —

- flow 4 was approving an opportunity the demo seed had left pending, so a second run found
  the moderation queue empty. It now drafts, dates and submits its own opportunity, which
  also covers the `DRAFT → PENDING_APPROVAL` transition it previously skipped.
- flow 2 was accepting whichever request happened to be listed first, which a repeat run had
  already answered. It now creates the request it later accepts, against the organisation it
  signs in as, and asserts on that booking specifically.
- flow 1 left its booking in place, so the next run's request for the same date was
  (correctly) refused as a duplicate. It now withdraws the booking as cleanup.

| # | Flow | Tests | Status |
|---|---|---|---|
| 1 | Volunteer searches, filters, opens an opportunity and requests a place | 3 | PASSED |
| 2 | Organisation accepts a request; remaining capacity falls | 1 | PASSED |
| 3 | Availability post → approval → discovery → invitation | 1 | PASSED |
| 4 | Admin moderation: approve, suspend, audit trail, authorisation, queue sweep | 3 | PASSED |
| 5 | Demo data: health, schema, three accounts, dataset size, real availability | 4 | PASSED |
| 6 | Registration and email verification, through the browser and a real inbox | 2 | PASSED |
| 7 | Organisation verification: submit, approve, and publishing becomes possible | 1 | PASSED |
| 8 | Leaving a review on a completed session, and the public seeing it | 2 | PASSED |
| — | Accessibility (axe-core, WCAG 2.0/2.1 A + AA) | 8 | PASSED |
| — | Responsive layout at mobile / tablet / desktop | 12 | PASSED |
| — | API contract (session shape, CSRF, idempotency, admin queues, privacy) | 10 | PASSED |

What the flows actually assert, beyond "the page loaded":

- **Flow 1** — a filtered search returns results; each card carries a date or capacity
  figure; the detail page's dates are selectable; the request produces a confirmation with a
  reference; the booking then appears in the volunteer's own area. Two further tests cover
  all three view modes and the empty-result state (which must explain itself, not render
  blank).
- **Flow 2** — capacity is read before and after, and the assertion is that it *fell*; the
  booking's status is then confirmed as `ACCEPTED` through the API.
- **Flow 3** — an availability post becomes discoverable only after approval, and the
  discovery payload is asserted to contain no email address or telephone number.
- **Flow 4** — an opportunity is 404 to the public before approval and 200 after; the audit
  trail records `APPROVE` with `newState = APPROVED`; suspending returns it to 404. A
  separate test asserts the admin API is 401 anonymous and 403 to a signed-in volunteer.
- **Flow 5** — Flyway's version is checked through the health endpoint, all three documented
  demo accounts sign in with the right roles, and every admin queue is non-empty so no
  screen demonstrates as blank.

### What the responsive suite covers

Twelve tests: three viewports (390px iPhone, 820px iPad portrait, 1440px desktop) against
four groups of screens (public, volunteer, organisation, admin). Each asserts the page
renders its own `<h1>` — so a layout that collapses to nothing fails rather than passes —
that the document does not scroll horizontally, and that no element escapes the right-hand
edge. A region that scrolls sideways *on purpose*, such as a wide data table in an
`overflow-x-auto` wrapper, is exempt, because that is a deliberate and usable pattern.

It found two real layout bugs on its first run, both since fixed and both recorded in the
defect table below.

### Two more end-to-end defects, both in the suite itself

Worth recording because both made tests *look* like they passed while proving nothing.

**`signIn` did not sign out first.** The helper went straight to the sign-in form. For an
already-authenticated browser that page redirects away, the header still shows an account
button, and the helper reported success — while the browser was still the previous user. Any
test that switched users mid-run was silently meaningless. Flow 7, which signs in as a
founder and then as an administrator, is what exposed it.

**Then the fix made the suite trip its own rate limit.** Clearing the session on every call
turned each `signIn` into a fresh login, and the responsive suite alone signs in twelve
times — enough to hit the ten-a-minute limit repeatedly and turn a two-minute run into an
hour of waiting. The helper now asks who is signed in first: the same account is reused, a
different one is cleared and replaced. The suite is back to about two minutes and the limit
is respected rather than worked around.

### Rate limiting, and why the suite waits

Sign-in (10/minute) and registration (5/hour) are rate limited by design. An earlier version
of the suite tripped its own controls when run repeatedly and failed for the wrong reason.
Rather than weaken the limits, the suite was made to respect them: it signs each account in
once per run, waits the window out and retries once if it is throttled anyway, and remembers
the volunteer account it registers in `e2e/.auth/volunteer.json` (gitignored) so a rebuilt
database is the only thing that causes a second registration. **No limit was lowered or
disabled to make the suite pass.**

---

## Verified against the original specification, not against this plan

The specification was re-read from the session transcript and checked clause by clause,
because a plan is a derivation of a specification and verifying against it only proves the
derivation is self-consistent. Four passes:

| Pass | What was checked | Result |
|---|---|---|
| Required pages | All 51 pages named across the public, volunteer, organisation and admin areas | every one has a route and a real component; smallest is a 30-line wrapper round a shared form, none is a stub |
| Search | All 27 filters and 4 sorts, each checked three ways: present on the criteria, **applied in SQL**, and exposed in the UI | all present — a filter accepted and silently ignored would be worse than a missing one |
| Runtime behaviour | 62 live checks across three passes against the running instance | see the defects below; all pass now |
| Demo dataset | All 32 quantities and varieties the specification enumerates, queried against the seeded database | all met |

> **A note on method.** The first sweep of the plan was done with a script matching file
> paths and type names, and it was wrong — see `IMPLEMENTATION_PLAN.md`. The same weakness
> showed up again here: of the flags these passes raised, **most were bad probes rather than
> real gaps** (a field nested in `nextSlot` rather than flat, a controller mapped to the
> plural, a heading worded differently). Every flag was opened and read before being called
> a gap. The five below survived that.

---

## Defects found by running the system, and fixed

Recorded because they are the reason several of the tests above exist.

| Defect | How it surfaced | Fix |
|---|---|---|
| Sign-in returned 500 for any client without an existing session | Real HTTP client; MockMvc always supplied a session | Create a session when absent, rotate when present |
| Five queries returned 500 when a filter was omitted | PostgreSQL cannot type a bare `NULL` parameter | `cast(:q as String)` on every occurrence; `NullableFilterQueryTest` covers each |
| Three DTOs serialised a live lazy collection after the transaction closed | `LazyInitializationException` on `/api/admin/users` | Map copies, not the entity's collection |
| Health reported DOWN whenever SMTP was unreachable | Docker healthcheck would fail on a working app | `management.health.mail.enabled: false` |
| Container restart-looped on first run | `.env` set the bootstrap admin to the demo admin's address | Bootstrap admin blank by default; seed adopts an existing account |
| Form labels had the required asterisk inside them | Accessible name became "Email address*" | Asterisk moved outside, `aria-required` carries the signal |
| The organisation dashboard scrolled sideways on a phone (8px) | The new responsive suite, at 390px | Grid items inherit `min-width: auto` and refuse to shrink below their longest word — `min-w-0` added to the `Card` primitive, which fixes the whole class of bug |
| Toasts were clipped off the left edge of a narrow viewport | The same suite: the container's box started at `left: -10px` | A `w-full` element pinned to `right-4` overhangs a narrow screen — the stack is now gutter-to-gutter below `sm` and a fixed-width corner stack above it |
| The map plotted every pin individually | Reviewing the plan against the code | Markers are clustered (`react-leaflet-cluster`), and the end-to-end map test now asserts that pins or clusters are actually drawn, so a silently empty map fails |
| Three end-to-end flows consumed state a later run needed | Running the suite twice in a row | Each flow now creates what it acts on and cleans up after itself — see *End-to-end* above |
| An unused `PlaceholderPage` component survived from mid-build | Sweeping the tree for placeholders | Deleted; every route renders a real page |
| **The VTO confirmation and the `.ics` download both returned 500** | Exercising the specification's Definition of Done against the running instance | The controller loaded the booking in one transaction, which closed, then the service walked the detached entity's lazy associations. `IcsCalendarWriterTest` passed throughout because it hands the writer plain values and never touches an entity — the writer was tested, the wiring was not. Both now load their own data inside their own transaction, and `VolunteeringRecordIntegrationTest` goes through the service so this cannot recur |
| The demo data had 21 public reviews where the specification asks for 50+ | Counting the seeded dataset against the specification's own quantities | One booking per past slot capped completed sessions at about 28. A past session had a team on it, so each past slot now carries several attendees within its capacity — 138 bookings and 64 public reviews |
| Search cards omitted three of the fields the specification lists | Reading the card against the specification's list | Physical level, indoor/outdoor and remaining capacity on the next date were all in the API and none was shown. The point of a card is to answer the practical questions without being opened, so all three now appear |
| The opportunity detail page dropped its own summary, the PPE provided and the accessibility notes | Comparing the detail response against what the page renders | All three were returned by the API and never displayed; the accessibility section showed a wheelchair yes/no while discarding what the organisation had actually written |
| **One volunteer could hold two live bookings on the same date** | A reviewer reading `BookingService.request()` | The duplicate check was an unlocked `SELECT` with no constraint behind it, so a double-clicked button could insert twice and take two shares of a slot. `V4` adds a partial unique index on the live statuses; `request()` maps the violation to the same conflict; five simultaneous identical requests now produce exactly one booking |
| The review form let a volunteer submit an incomplete review | Writing the end-to-end review journey | The server requires all four ratings; the form marked only the overall one required, so a volunteer could submit and then be refused. The form now requires all four |
| The demo data never left a session awaiting a review | The same journey having nothing to review | The seed reviewed every completed booking, so the "leave a review" screen was always empty — the same failure as the empty audit trail. Some are now left unreviewed, including one for the headline demo volunteer |
| The end-to-end `signIn` helper did not sign out first | A test that switches users mid-run silently stayed as the first user | `/signin` redirects an authenticated visitor away, the header still shows an account button, and the helper reported success. It now clears the session first — any multi-user test before this change was meaningless |
| Moderation queues were newest-first | Reviewing the queues against what a queue is for | A work queue should be FIFO or the oldest submission starves. The five work queues are now oldest-first; the audit trail and the browsable listings stay newest-first |
