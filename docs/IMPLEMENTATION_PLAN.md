# Backend swap completion plan

The original Java backend has been replaced by the Node.js and TypeScript application in
`backend/`. The React frontend, PostgreSQL schema, API contract and Playwright suite remain
part of the same GiveDay application.

## Completion record

- [x] Port the REST endpoints and preserve the API contract.
- [x] Port deterministic demo data generation and generated placeholder images.
- [x] Port PostgreSQL migrations and validate Flyway-compatible checksums.
- [x] Port PostgreSQL-backed security, permissions, booking, waitlist, moderation, media,
  notification and scheduler tests.
- [x] Add integration coverage for organisations, conversations, invitations, search,
  demo seeding and user-scoped IDOR behavior.
- [x] Build the frontend and copy its production output into the backend's static directory.
- [x] Switch Docker, Compose, CI, docs and ignore rules to Node.js 24.
- [x] Remove the Java backend and install the Node backend at `backend/`.
- [x] Run the complete test suite and full-stack Playwright suite after the final swap.

See [implementation status](IMPLEMENTATION_STATUS.md) for verification results and the
[architecture](ARCHITECTURE.md) for the current runtime design.
