# GiveDay engineering conventions

Every contributor (human or agent) must follow this document. It exists so that work
done in parallel fits together without rework.

## Environment

- **JDK 21 is required.** If it is not on your `PATH`, point Maven at it explicitly rather
  than changing the project's target level:
  ```bash
  JAVA_HOME=/path/to/jdk-21 mvn -f backend/pom.xml <goals>
  ```
  On PowerShell: `$env:JAVA_HOME = 'C:\path	o\jdk-21'; mvn ...`
- **Node 20+** for the frontend and the end-to-end suite.
- **Docker** for the integration tests (Testcontainers) and for running the stack. If
  Testcontainers cannot find your Docker daemon, see the escape hatch in the README's
  *Tests* section — it still runs against real PostgreSQL 16.

## The database schema is the contract

`backend/src/main/resources/db/migration/V1__initial_schema.sql` (plus `V2`, `V3`) is the
single source of truth. Hibernate runs with `ddl-auto=validate`, so entity mappings must
match the migrated schema exactly.

**Migrations already committed are immutable.** If you genuinely need a schema change,
add a new `V<n>__description.sql` file — never edit `V1`, `V2` or `V3`.

## Backend package layout

```
com.giveday
  api/           REST controllers. Thin: validate input, delegate, map to DTO.
  service/       Business logic and @Transactional boundaries.
  repository/    Spring Data repositories and query methods only.
  domain/        JPA entities and domain enums.
  dto/           Immutable request/response records. Never expose entities.
  mapper/        Entity -> DTO mapping.
  security/      Authentication, authorisation helpers.
  config/        Spring configuration and @ConfigurationProperties.
  notification/  In-app notifications and email.
  storage/       Media storage abstraction.
  search/        Opportunity and volunteer search.
  admin/         Admin-only services and controllers.
  seed/          Demo data generation.
  support/       Cross-cutting helpers (ApiException, error handling).
```

Rules:
- Controllers contain **no** business logic and **no** repository calls beyond delegation.
- Repositories contain **no** workflow logic.
- All write workflows are `@Transactional` in the **service** layer.
- **Constructor injection only.** No `@Autowired` fields.
- DTOs are Java `record`s. Entities are never returned from a controller.
- No `Utils` dumping grounds; name helpers for what they do.
- No commented-out code, no `TODO` placeholders, no unimplemented stubs.

## Entity conventions

- `@Id private UUID id;` assigned by the application (there is no DB default).
  Assign in a `@PrePersist` callback if null.
- `timestamptz` columns map to `java.time.Instant`.
- `date` maps to `LocalDate`, `time` maps to `LocalTime`.
- `numeric(9,6)` (latitude/longitude) maps to `BigDecimal` with
  `@Column(precision = 9, scale = 6)`.
- `version bigint` maps to `@Version private long version;`.
- Associations are `FetchType.LAZY` unless there is a stated reason otherwise.
  Avoid N+1: use `@EntityGraph` or a `join fetch` query.
- Enums are stored as `varchar` and mapped with `@Enumerated(EnumType.STRING)`.
  The database `CHECK` constraints define the permitted values — the Java enum
  constants must match them exactly.

## Errors

Throw `com.giveday.support.ApiException` (factory methods: `notFound`, `forbidden`,
`conflict`, `badRequest`, `unprocessable`). `GlobalExceptionHandler` turns these into
RFC 9457 `ProblemDetail` responses carrying a machine-readable `code`. Never leak stack
traces, SQL or filesystem paths.

## Pagination

Every collection endpoint that can grow returns `com.giveday.dto.PageResponse<T>`:
`{ items, page, pageSize, totalItems, totalPages }`. Clamp `pageSize` to
`giveday.search.max-page-size` (100).

## Authorisation

Backend authorisation is authoritative; the frontend only hides things for UX.
Every endpoint that touches a user- or organisation-scoped resource must verify the
caller owns or belongs to that resource — **no IDOR**. Use
`com.giveday.security.CurrentUser` to obtain the principal. Roles are
`VOLUNTEER`, `ORGANISATION`, `PLATFORM_ADMIN` (Spring authorities are `ROLE_`-prefixed).

## Configuration

All policy values come from `com.giveday.config.GiveDayProperties` (`giveday.*` in
`application.yml`). Never hard-code a timeout, page size, radius, TTL or threshold.

## OpenAPI

Annotate controllers with `@Tag`, and operations with `@Operation` summaries. The spec is
generated from the real DTOs — do not hand-write schema.

## Testing

- Integration tests extend `com.giveday.AbstractPostgresTest` (real PostgreSQL via
  Testcontainers, Flyway + Hibernate validation).
- Unit tests for service logic use plain JUnit 5 + Mockito, no Spring context.
- Run: `JAVA_HOME=... mvn -f backend/pom.xml test`.

## Frontend conventions

- React 18 + TypeScript + Vite + React Router + TanStack Query + Tailwind.
- **No raw `fetch()` in components.** All network access goes through `src/api/*`
  modules built on the shared client in `src/api/client.ts`.
- Server state is TanStack Query. Local UI state is `useState`/`useReducer`.
  No Redux.
- Forms: React Hook Form + Zod resolver for anything beyond a single field.
- Backend `ProblemDetail` errors are mapped to field errors by the shared helper
  in `src/api/errors.ts`.
- Accessibility is a requirement, not a polish step: semantic HTML, labelled inputs,
  visible focus, keyboard-operable dialogs, alt text, and a list equivalent for every
  map interaction. Target WCAG 2.2 AA.
- Every page needs deliberate loading, empty and error states.
- Design language: clean modern marketplace (think property/travel search), generous
  spacing, restrained colour, consistent cards. Not a colourful charity aesthetic.

## Style

- Descriptive names; small classes and functions.
- Comments only where the reasoning is non-obvious. Do not narrate the obvious.
- British English in user-facing copy ("organisation", "favourite", "programme").
