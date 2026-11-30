# Implementation status

The production backend has been ported from Java to Node.js and TypeScript. Its route
registry matches the prior backend's 175 endpoints. The migration retains the six SQL files
and Flyway history format, so existing installations can continue on the same database.

## Verification

The following checks were run during the backend swap:

| Check | Result |
|---|---|
| Backend integration suite against PostgreSQL 16 | 35 files, 180 tests passed |
| Organisation, conversation, invitation, search, seed and IDOR integration coverage | 6 files, 13 tests passed |
| Backend TypeScript type check | Passed |
| Frontend production build | Passed with Vite |
| Backend production build | Passed; copies the frontend bundle into `backend/public` |
| Frontend unit tests | 13 files, 68 tests passed |
| Frontend and end-to-end TypeScript checks | Passed |
| Frontend and e2e formatting checks | Passed |
| Frontend ESLint | Passed with 10 existing Fast Refresh warnings and no errors |
| Dependency audits (backend, frontend, e2e) | Passed; no reported vulnerabilities |
| Migration checksum compatibility | All six Node-computed checksums exactly match the Flyway checksums in the running Java-created database |
| Docker production image | Built successfully with Node 24 Alpine, static frontend assets and DejaVu fonts |
| Compose demo stack | PostgreSQL healthy, app readiness UP, demo opportunities searchable on host port 8081 |
| Playwright full stack suite | 47 tests passed, including accessibility, API, user journeys, email verification and responsive layout |

The verification results above are the final post-swap run. The test and build commands are
in the [README](../README.md). CI runs these checks on every push and pull request.

## Delivered capabilities

- Node API, static SPA host, scheduled jobs, mail delivery, PostgreSQL access and deterministic demo seeding.
- Authentication, CSRF protection, sessions, rate limits, proxy trust controls, role and object authorization, moderation, messaging, bookings, waitlists, reviews, saved searches and media.
- Six versioned schema migrations with Flyway-compatible checksums and validation.
- Docker Compose application and database services, Node 24 production image and CI workflow.
- PostgreSQL-backed integration tests plus frontend and Playwright test suites.

## Runtime data volumes

Demo seeding creates 94 users, 25 organisations, 78 opportunities and 138 bookings, with
additional slots, media and related demonstration records. Seeding runs once per database
and remains disabled unless explicitly enabled.
