# Engineering conventions

## Backend

- Use Node.js 24, TypeScript, native ES modules and explicit `.js` extensions in relative
  imports.
- Keep route handlers focused on HTTP parsing and responses. Put business policy and
  authorization in services; use `src/repository` for reusable SQL query helpers.
- Use parameterised SQL for all data access. Keep multi-row invariants inside transactions
  and enforce critical constraints in PostgreSQL.
- Validate request bodies at the boundary. Map database rows to explicit response shapes;
  never return arbitrary row objects containing private fields.
- Keep errors in the common problem-response format. Do not expose database errors,
  filesystem paths, credentials or stack traces to clients.
- Add schema changes as a new immutable `backend/db/migration/V<n>__description.sql`.

## Frontend

- Use React and TypeScript. Keep API calls in the existing client layer and validate form
  input before submission for usability; the backend remains authoritative.
- Preserve keyboard access, visible focus, responsive layouts and accessible names.
- Serve the production build from the backend's same origin.

## Tests and checks

- Backend tests use Vitest and PostgreSQL 16. Integration tests should verify externally
  visible behavior and important database invariants.
- Frontend tests use Vitest. Browser flows use Playwright in `e2e/`.
- Before handing off, run the relevant type checks, tests and production builds. For backend
  integration tests, set `GIVEDAY_TEST_DB_URL` to a PostgreSQL administrative database
  where the test role can create and drop databases.

## Security

- Every authenticated mutation must preserve the CSRF check.
- Enforce both role-level and object-level authorization on the server.
- Trust `X-Forwarded-For` only when the immediate peer is configured in `TRUSTED_PROXIES`.
- Keep demo credentials and secrets out of production configuration.
