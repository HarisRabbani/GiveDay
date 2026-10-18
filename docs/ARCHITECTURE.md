# GiveDay architecture

GiveDay is a UK-focused two-sided volunteering marketplace. This document explains
how the system is put together, and — as importantly — what was deliberately left
out. See [`DATA_MODEL.md`](./DATA_MODEL.md) for the schema and
[`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) for build status.

## 1. Component overview

GiveDay is one deployable unit: a single Spring Boot application that serves the
REST API, the compiled React single-page application, and uploaded media, backed
by one PostgreSQL database.

```mermaid
flowchart LR
    subgraph Browser
        SPA["React SPA\n(TanStack Query, React Router)"]
    end

    subgraph Container["Application container (Spring Boot, port 8080)"]
        Static["Static resource handler\n(serves compiled SPA + falls back to index.html)"]
        API["REST API\n(api / service / repository layers)"]
        Sched["Scheduled jobs\n(freshness, reminders, saved-search alerts)"]
        Media["Media storage\n(local filesystem)"]
    end

    DB[("PostgreSQL 16")]
    SMTP[["SMTP server"]]

    Browser -- "HTTPS, same-origin cookie" --> Static
    Browser -- "HTTPS, XHR/fetch, session cookie + CSRF header" --> API
    API --> DB
    Sched --> DB
    Sched --> SMTP
    API --> Media
    API --> SMTP
```

A request for `/opportunities/123` (a client-side route) or `/api/opportunities/123`
(a data call) both land on the same origin, the same port, and the same TLS
certificate. There is no reverse proxy required to make cookies or CSRF work
correctly, though a production deployment would typically still sit behind a
load balancer or TLS-terminating proxy for operational reasons — that proxy plays
no part in the application's own security model.

Request flow for a typical read (e.g. opportunity search):

1. Browser sends `GET /api/opportunities/search?...` with the `GIVEDAY_SESSION`
   cookie attached automatically (same-origin).
2. Spring Security's filter chain (`SecurityConfig`) evaluates the request against
   `authorizeHttpRequests` — this path is in the public-GET allow-list, so no
   authentication is required.
3. The controller in `com.giveday.api` binds and validates the query, delegates to
   a `service`, which builds the query via the `repository` layer.
4. The repository issues a query against `opportunity` joined to
   `opportunity_slot`, filtered by moderation status, and ordered by full-text
   rank and/or Haversine distance (§6).
5. The service maps entities to DTOs (never the entities themselves — see §3) and
   wraps the page in `PageResponse<T>`.
6. `GlobalExceptionHandler` is the only place that would intervene on failure,
   turning any exception into an RFC 9457 `ProblemDetail`.

## 2. Why a single application container

GiveDay deliberately runs as one Spring Boot process rather than a browser app and
API on separate origins:

- **Same-origin cookie security.** The session cookie (`GIVEDAY_SESSION`) and the
  CSRF cookie (`XSRF-TOKEN`) are set with `SameSite=Lax` and, in production,
  `Secure=true`. Same-origin means no cross-site cookie policy tuning, no
  `Access-Control-Allow-Credentials` gymnastics, and no risk of a misconfigured
  CORS policy accidentally widening the attack surface. `SecurityConfig`'s CORS
  bean only registers configuration at all when `giveday.security.dev-origins` is
  set — production ships with **no** CORS configuration, because it needs none.
- **Simple deployment topology.** One container, one process, one port. There is
  no service discovery, no separate static-hosting/CDN pipeline to keep in sync
  with API releases, and no risk of a frontend and backend deployment drifting out
  of version lockstep — they are built and shipped together by the `frontend`
  Maven profile (`backend/pom.xml`), which runs `npm ci && npm run build` and
  copies `frontend/dist` into `target/classes/static`. `SpaForwardingConfig` then
  serves those files and falls back to `index.html` for any path that is not a
  real static asset and not one of the server-owned prefixes (`api/`,
  `actuator/`, `v3/api-docs`, `swagger-ui`), so client-side routes survive a full
  page reload.
- **Fewer moving parts to operate.** For a V1 marketplace at this scale, a second
  process buys nothing but ops overhead.

**Explicitly not present, and not planned for V1:** no microservices, no
message broker (Kafka/RabbitMQ), no cache layer (Redis), no search cluster
(Elasticsearch), no container orchestration (Kubernetes). Every one of the
capabilities those tools usually provide is met a simpler way within the single
process — see §6, §7 and §10.

## 3. Backend layering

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

The rules that keep this layout from rotting into a ball of mud as more agents
and engineers touch it in parallel:

- **Controllers are thin.** They validate the request shape (via `@Valid` DTOs),
  call exactly one service method, and map the result to a response DTO. No
  business rule, no repository call, no transaction annotation belongs in
  `api/`.
- **Transactions live in the service layer.** Every write workflow that touches
  more than one aggregate (e.g. accepting a booking, which updates the booking
  and may need to check slot capacity) is `@Transactional` at the service method,
  not scattered across repository calls.
- **Entities never cross the REST boundary.** `dto/` records are what
  controllers accept and return. This is not a style preference: it stops
  Jackson from serialising lazy associations it should not touch, and it stops
  the wire format from being accidentally coupled to a column rename.
- **Repositories hold no workflow logic.** Spring Data query methods and, where
  needed, a `@Query` — nothing else.
- **Constructor injection only.** No field `@Autowired`. This is what makes the
  unit-testing story in `IMPLEMENTATION_PLAN.md` §11 viable without a Spring
  context.

## 4. Frontend architecture

- **React 18 + TypeScript + Vite.** Vite gives a fast dev server with a proxy to
  the backend during development (`giveday.security.dev-origins` accommodates
  this split-origin dev mode; production is same-origin as above).
- **React Router** owns client-side navigation. Route params (opportunity id,
  organisation slug) drive data fetching, not global state.
- **TanStack Query is the server-state layer.** Every piece of data that lives in
  the database is fetched, cached and invalidated through TanStack Query. There
  is **no Redux** and no other global client-state store — UI-only state
  (a form's current step, a filter drawer's open/closed state) is local
  `useState`/`useReducer`, and anything that survives a refresh belongs on the
  server, not in the browser.
- **A typed API layer, no raw `fetch()` in components.** All network access goes
  through `src/api/*` modules built on a shared client (`src/api/client.ts`).
  This is where the CSRF header (`X-XSRF-TOKEN`, read from the `XSRF-TOKEN`
  cookie) is attached to every mutating request, and where a `ProblemDetail`
  error response is normalised into a shape the UI can render — including
  mapping the `errors` array from `GlobalExceptionHandler` onto React Hook Form
  field errors (`src/api/errors.ts`).
- **Forms: React Hook Form + Zod.** Any form beyond a single field gets a Zod
  schema as its resolver, so client-side validation rules and the shape of the
  data sent to the API are declared once and checked at compile time.
- **Accessibility and responsiveness are default requirements**, not a later
  pass: semantic HTML, labelled inputs, visible focus states, keyboard-operable
  dialogs, alt text, and a list-equivalent for every map interaction (WCAG 2.2
  AA target). The map/list/split discovery view exists precisely so that the
  list is never a second-class citizen next to the map.

## 5. Schema management

Flyway is the single source of truth for the database schema
(`backend/src/main/resources/db/migration`), and Hibernate runs with
`spring.jpa.hibernate.ddl-auto: validate` — it checks that every entity mapping
matches the migrated schema exactly and refuses to start if it does not. Hibernate
never creates or alters a table.

**Migrations are immutable once committed.** `V1__initial_schema.sql`,
`V2__reference_data.sql` and `V3__search_indexes.sql` are never edited after the
fact; a schema change ships as a new `V<n>__description.sql` file. This is not
bureaucracy for its own sake:

- Flyway tracks applied migrations by checksum. Editing an already-applied
  migration breaks every environment that already ran it — local dev databases,
  CI, and any deployed instance all fail validation the next time they migrate.
- An immutable migration history is also the actual audit trail of how the schema
  evolved, which matters once real data exists in it.

`ddl-auto=validate` plus immutable migrations together mean the schema in the
repository and the schema in any running database are always the same artefact,
never something Hibernate inferred at runtime.

## 6. Search design

GiveDay's discovery search combines three techniques directly on PostgreSQL,
without adding a search engine:

1. **Structured relational filters.** Activity type, cause type, cost type,
   environment, physical level, group size, DBS requirement, wheelchair
   accessibility, corporate-friendliness and moderation status are all ordinary
   columns or join tables, filtered with plain `WHERE` clauses and indexed
   accordingly (`ix_opportunity_status`, `ix_opportunity_public_search`,
   `ix_opportunity_corporate`, and the `opportunity_activity_type` /
   `opportunity_cause_type` join tables).
2. **Haversine distance on numeric lat/long columns.** `opportunity.latitude`
   and `opportunity.longitude` are plain `numeric(9,6)` columns (see
   [`DATA_MODEL.md`](./DATA_MODEL.md#coordinates)). Distance from a search
   origin is computed with the standard Haversine formula in the query, and
   results can be filtered to a radius or ordered by distance. There is no
   PostGIS extension — at GiveDay's scale (a national UK marketplace, not global
   geospatial analytics) a well-indexed numeric-column calculation is both
   simpler to operate and fast enough, and it avoids taking a dependency on a
   PostgreSQL extension that must be enabled per-database.
3. **PostgreSQL full-text search on a maintained `search_text` column.**
   `opportunity.search_text` is a plain `text` column that the application
   populates on every save, concatenating the title, summary, description,
   organisation name, and activity/cause labels. `V3__search_indexes.sql`
   builds `ix_opportunity_search_text` as a GIN index over
   `to_tsvector('english', coalesce(search_text, ''))`. Because the two-argument
   form of `to_tsvector` with a constant configuration is `IMMUTABLE`, it can be
   indexed directly as an expression index — no separate generated `tsvector`
   column or trigger is required. A free-text query is matched with
   `plainto_tsquery`/`websearch_to_tsquery` against the same expression.

### How the three combine, and what orders the results

The three techniques above answer *which* opportunities match. What orders them is a
separate decision, and the case that matters is a text query **and** a location together —
which is what "gardening near Manchester" actually is.

**The rule: distance filters, relevance orders.**

| What the volunteer gave | Default order |
|---|---|
| A text query | `RELEVANCE` — best text match first |
| A location, no text | `SOONEST` — the next available date |
| Both | The radius excludes anything too far; the remainder is ordered by relevance, with distance as the tie-break |
| Neither | `SOONEST` |

Relevance is `ts_rank_cd` over the same GIN-indexed `to_tsvector` the filter already uses,
so no second index is needed. `ts_rank_cd` rather than `ts_rank` because it accounts for how
close the matched terms sit to one another: for "beach clean" it prefers a listing about
cleaning a beach over one that mentions a beach in one paragraph and cleaning in another,
which is what a reader means by a better match.

A caller can always override the default with an explicit `sort`, and `RELEVANCE` asked for
without a text query falls back to `SOONEST` rather than failing — there is nothing to rank
against, and refusing a harmless combination would only be unhelpful.

**The alternative, and why it was rejected.** The obvious other option is a blended score,
something like `rank / (1 + km)`, mixing relevance and distance into one number. It is
rejected on purpose: the weighting would be arbitrary, it cannot be explained to a
volunteer, and it lets an irrelevant opportunity round the corner beat a relevant one twenty
minutes away. A radius is something a person already understands and has chosen deliberately
— "within 25km" is a real statement of what they will travel — so the honest reading is that
everything inside it is acceptable, and the remaining question is which one best matches what
they asked for. A rule someone can predict is worth more here than a cleverer one they cannot.

This is deliberately **not Elasticsearch**: the search surface (structured
facets + one full-text field + distance) does not need a separate index to
keep in sync, a cluster to operate, or a second query language. PostgreSQL's own
planner uses the GIN index and the B-tree indexes from `V3` together for the
common access path — moderation status first, then the rest.

## 7. Booking concurrency

A slot's remaining capacity is never stored as a counter column — it is always
**computed from `ACCEPTED` bookings** against `opportunity_slot.capacity`, using
the partial index `ix_booking_accepted_by_slot ON booking (slot_id) WHERE status
= 'ACCEPTED'`. Deriving capacity rather than maintaining a counter means there is
no separate value that can drift out of sync with the actual accepted bookings.

The risk this design has to defend against is two organisation staff (or two
scheduled processes) accepting requests into the same slot at the same moment,
both observing "space available" before either commit lands. GiveDay closes that
race with locking on `opportunity_slot`:

- **Pessimistic locking** (`SELECT ... FOR UPDATE` on the target
  `opportunity_slot` row) inside the accept transaction serialises concurrent
  accept attempts against the same slot, so the second transaction re-reads
  capacity after the first has committed.
- **Optimistic locking** via `opportunity_slot.version` (mapped to
  `@Version private long version;`) additionally protects slot edits (capacity
  changes, cancellation) against a lost update, and surfaces as a 409
  `concurrent_modification` response through `GlobalExceptionHandler`'s
  `OptimisticLockingFailureException` handler when it fires.

The invariant under test (see `IMPLEMENTATION_PLAN.md` §11) is: it must be
impossible for two concurrent accept transactions to together push accepted
bookings past `opportunity_slot.capacity`.

### A second race, on the request side

Acceptance is not the only path that needed defending. `BookingService.request()` checked
for an existing booking with an unlocked `SELECT` and then inserted, with nothing behind it —
so two requests sent at once by the *same* volunteer for the *same* slot could both pass the
check and both insert, giving one person two live bookings on one date and twice their share
of the slot. A double-clicked button or a client retry after a timeout was enough.

The fix follows the same principle as the review-duplicate rule elsewhere in the codebase:
the service keeps its check for a good error message, and a **partial unique index**
(`ux_booking_live_per_volunteer_slot ON booking (slot_id, organiser_user_id) WHERE status IN
('REQUESTED','ACCEPTED')`, in `V4`) is what actually makes the rule true. The insert's
constraint violation is translated into the same conflict the pre-check raises, so the caller
sees one answer either way. It is partial because only live claims should conflict — someone
who withdrew or was declined must be free to ask again, and those rows stay for the history.

### Waiting lists are a queue, not a starting pistol

When a cancellation frees capacity, the freed places are **offered** to the longest-waiting
volunteers in turn rather than announced to everyone. The earlier behaviour — notify all and
let them race — rewards whoever happens to be holding their phone, and tells a hundred people
about a place only one can have.

An offer holds a place, so it has to expire: `giveday.waitlist.offer-ttl-hours` bounds it, and
an hourly job reclaims anything unanswered and passes it to the next person, who is *not* the
one who just let it lapse. Taking up an offer goes through the ordinary `request()` path, so
an offer is a shortcut to the front of the queue and nothing more — the notice period, group
size, capacity and duplicate rules all still apply.

## 8. Scheduled jobs

`GiveDayApplication` is annotated `@EnableScheduling`; jobs run in-process, with
every cron expression resolved from configuration rather than hard-coded, so an
operator can retune them without a code change. Three live on dedicated
schedulers and three (availability-post expiry, invitation expiry and waitlist reclaim)
sit on the service that owns the records they age out:

| Job | Purpose | Property |
|---|---|---|
| Opportunity freshness check | Moves an `APPROVED` opportunity whose `last_availability_confirmed_at` has exceeded `giveday.freshness.stale-after` into `NEEDS_RECONFIRMATION`, removing it from public search; sends a reminder `giveday.freshness.remind-before` the deadline | `giveday.freshness.check-cron` |
| Booking reminders | Sends a reminder email at `giveday.reminders.days-before` days ahead of a booking's slot date, recording each send in `booking_reminder` so it is never repeated | `giveday.reminders.booking-cron` |
| Saved-search alerts | Finds new matches for saved searches with `alerts_enabled = true`, emails up to `giveday.saved-search.max-opportunities-per-alert` per run, and records `saved_search_match` so a match is never re-notified | `giveday.saved-search.alert-cron` |
| Availability post expiry | Moves an `APPROVED` availability post past its `expires_at` to `EXPIRED`, so a volunteer's stale offer stops appearing to organisations | `giveday.availability.expiry-cron` |
| Invitation expiry | Moves a `PENDING` invitation past its expiry to `EXPIRED`, so an unanswered invitation does not sit open indefinitely | `giveday.invitations.expiry-cron` |
| Waitlist offer reclaim | Takes back a freed place offered to a waiting volunteer who did not answer within `giveday.waitlist.offer-ttl-hours`, and passes it to the next person in the queue — so one unresponsive person cannot hold a place until the date passes | `giveday.waitlist.reclaim-cron` |

Running these as in-process `@Scheduled` tasks (rather than a separate job
runner) is consistent with the single-container principle in §2: there is one
process, one deployment, and no distributed-scheduling problem to solve because
there is only ever one instance running these jobs. If GiveDay is later run with
multiple application replicas, this is the first place that would need a
distributed lock or a move to a dedicated scheduler — a known, explicit future
extension point, not a current requirement.

## 9. Media storage abstraction

Uploaded media (opportunity images, organisation logos/images) goes through the
`com.giveday.storage.MediaStorage` interface: `store`, `read`, `size`, `delete`,
`exists`, all keyed by an opaque storage key that the implementation generates
itself — caller-supplied filenames are never used as a path, which rules out
path-traversal by construction.

V1 ships exactly one implementation, `LocalMediaStorage`, writing to
`giveday.storage.directory` on the container's filesystem (backed by a Docker
volume in production, per `docker/docker-compose.yml`). The interface is
deliberately narrow so that an object-store-backed implementation (S3-compatible,
say) could be dropped in later without touching any caller — but that
implementation does not exist yet, and no cloud SDK dependency has been added in
anticipation of it. This is the same discipline applied throughout: build the
seam, not the thing behind the seam, until the thing behind the seam is actually
needed.

## 10. Deliberate non-goals for V1, and future extension points

GiveDay V1 is scoped to what a single-team, single-region volunteering
marketplace needs, and no further. Explicitly out of scope, with the reasoning:

- **No microservices.** One bounded application with clear internal layering
  (§3) gives the modularity benefit without the operational cost of network
  boundaries, service discovery, and distributed transactions that a system of
  this size does not need.
- **No Redis or other cache layer.** Read volumes at V1 scale are served
  comfortably by PostgreSQL with the indexes in `V3__search_indexes.sql`; adding
  a cache before there is a measured need would add invalidation complexity for
  no observed benefit.
- **No Kafka or other message broker.** Every current workflow (notifications,
  emails, moderation events) is handled synchronously in a service transaction
  or by an in-process scheduled job (§8). There is no cross-service event
  contract to decouple yet.
- **No Elasticsearch.** Covered in §6 — PostgreSQL full-text search plus
  structured filters covers the specified search surface.
- **No Kubernetes.** A single container plus a database container, orchestrated
  with `docker compose`, matches the single-application-container design in §2.
- **No employer/SSO/enterprise identity integration.** Authentication is
  email/password with cookie sessions. `SecurityConfig`'s `UserDetailsService`
  seam and Spring Security's own provider abstraction are the natural extension
  point if OAuth2/SSO is needed later, but no such provider is wired in now.
- **No external object storage.** Covered in §9.

The common thread: every one of these is a seam that already exists in the
architecture (an interface, a layer boundary, a configuration property) rather
than infrastructure provisioned ahead of need. When one of these becomes a real
requirement, the change is additive — implement a new `MediaStorage`, add a
`UserDetailsService` that delegates to an SSO provider, introduce a message
broker behind the existing service boundaries — rather than a rearchitecture.
