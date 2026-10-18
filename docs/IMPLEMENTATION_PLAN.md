# GiveDay implementation plan

This is the working checklist for building GiveDay end to end. It is organised into
12 phases. Check an item only when it is genuinely done and verified — an unchecked
box means "not yet", not "in progress elsewhere".

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for how the pieces fit together and
[`DATA_MODEL.md`](./DATA_MODEL.md) for the schema this plan implements against.
Conventions for all work are in [`AGENT_CONVENTIONS.md`](./AGENT_CONVENTIONS.md).

---

## Phase 1 — Foundation

### Repository and build
- [x] Repository layout: `backend/`, `frontend/`, `docker/`, `e2e/`, `docs/`
- [x] Maven POM (`backend/pom.xml`) with Spring Boot 3.3.5 parent, Java 21
- [x] `frontend` Maven profile that builds the React app with `frontend-maven-plugin`
      and copies `frontend/dist` into `target/classes/static`
- [x] `frontend/package.json` with React 18, TypeScript, Vite, React Router,
      TanStack Query, React Hook Form, Zod, Tailwind, React Leaflet
- [x] `frontend/vite.config.ts` with a dev proxy to the backend for `/api`
- [x] `frontend/tsconfig.json` in strict mode
- [x] ESLint + Prettier configuration for the frontend
- [x] `frontend/src/main.tsx`, `App.tsx`, base router shell
- [x] Base Tailwind theme (spacing scale, colour palette, type scale) matching the
      "clean modern marketplace" design language

### Spring Boot skeleton
- [x] `GiveDayApplication` with `@SpringBootApplication`, `@ConfigurationPropertiesScan`,
      `@EnableScheduling`
- [x] `--create-with-dummy-data` bare CLI flag translated to
      `--giveday.demo-data.enabled=true` (`GiveDayApplication.translateDummyDataFlag`)
- [x] `application.yml` with every policy value externalised under `giveday.*`
      (no hard-coded timeouts, page sizes, radii, TTLs or thresholds)
- [x] `prod` Spring profile activated block (secure cookies, OpenAPI disabled by default)
- [x] `com.giveday.config.GiveDayProperties` binding all `giveday.*` configuration
      (demo data, bootstrap admin, storage, security, rate limits, tokens, freshness,
      saved search, reminders, invitations, search, email)
- [x] `Dockerfile` (repository root) — multi-stage build: Maven + Node build stage, slim JRE
      runtime stage, non-root user
- [x] `docker-compose.yml` (repository root, alongside `Dockerfile`; `docker/` holds the
      demo-data helper scripts) — application container + PostgreSQL 16 container,
      named volume for uploads, named volume for Postgres data, health checks
- [x] `.env.example` documenting every environment variable consumed by
      `application.yml`
- [x] `README.md` with local dev setup, Docker instructions, and a link to this plan

### Database and migrations
- [x] `V1__initial_schema.sql` — full 47-table schema (verified against a clean
      PostgreSQL 16 instance)
- [x] `V2__reference_data.sql` — activity types, cause types, physical levels,
      report reasons
- [x] `V3__search_indexes.sql` — full-text GIN index, organisation name index,
      public search composite index, accepted-booking partial index, unread
      notification partial index
- [x] Flyway configured (`spring.flyway.*`) with `validate-on-migrate: true`,
      `baseline-on-migrate: false`
- [x] `spring.jpa.hibernate.ddl-auto: validate` — Hibernate never mutates the schema
- [x] Persistence mapping for all 47 tables under `com.giveday.domain` — 37 entity
      classes plus 10 join/collection tables mapped through `@ElementCollection` and
      `@JoinTable`, matching the
      column types and constraints exactly (see [`AGENT_CONVENTIONS.md`](./AGENT_CONVENTIONS.md)
      entity conventions)
- [x] Domain enums matching every `CHECK (... IN (...))` constraint in V1

### Security and error-handling skeleton
- [x] `SecurityConfig` — session-cookie authentication, CSRF via `XSRF-TOKEN` cookie
      + `SpaCsrfTokenRequestHandler`, session-fixation protection
      (`ChangeSessionIdAuthenticationStrategy`), CORS locked to same-origin with
      opt-in dev origins, security headers (frame-deny, HSTS, referrer policy),
      authorisation rules for public GETs / `/api/admin/**` / authenticated `/api/**`
- [x] `AppUserPrincipal` (scalar-only `UserDetails`, never a detached entity)
- [x] `CurrentUser` helper (`find`, `require`, `requireId`, `findId`, `isPlatformAdmin`)
- [x] `SpaCsrfTokenRequestHandler` for SPA-compatible CSRF token delivery
- [x] `ApiException` with `notFound` / `forbidden` / `conflict` / `badRequest` /
      `unprocessable` / `tooManyRequests` factories
- [x] `GlobalExceptionHandler` — RFC 9457 `ProblemDetail` responses with a
      machine-readable `code`, field-level violations for validation failures,
      optimistic-locking mapped to 409, no stack traces/SQL/paths ever leaked
- [x] `PageResponse<T>` pagination envelope (`items`, `page`, `pageSize`,
      `totalItems`, `totalPages`)
- [x] `SpaForwardingConfig` — serves the compiled SPA from `static/`, falls back to
      `index.html` for client-side routes, never intercepts `/api`, `/actuator`,
      `/v3/api-docs`, `/swagger-ui`
- [x] `MediaStorage` interface (key-based, storage-agnostic)
- [x] `LocalMediaStorage` filesystem implementation
- [x] Rate limiting implementation (login, registration, password reset, messages,
      reports) enforcing `giveday.rate-limit.*`
- [x] `com.giveday.security.UserDetailsService` implementation backed by `app_user`
- [x] `com.giveday.security.AuthenticationSuccess`/`Failure` handlers returning
      `ProblemDetail`-shaped JSON rather than redirects

### Testing and tooling foundation
- [x] `AbstractPostgresTest` — Testcontainers PostgreSQL 16, Flyway + Hibernate
      validation on every integration test run
- [x] `backend/src/test/resources/application-test.yml`
- [x] `frontend` unit test runner configured (Vitest + Testing Library)
- [x] `e2e/` Playwright project scaffolded (config, base fixtures, one smoke test)
- [x] CI workflow (build backend, build frontend, run backend tests, run frontend
      tests) — even if only run locally/manually at this stage

---

## Phase 2 — Identity and organisations

### Registration and authentication
- [x] `POST /api/auth/register` — volunteer registration (email, password, display
      name), enforces case-insensitive email uniqueness (`ux_app_user_email_lower`)
- [x] Organisation sign-up: `POST /api/auth/register` then `POST /api/organisations`,
      which makes the creator the organisation's `ADMIN` member and assigns the
      `ORGANISATION` platform role, creates the `organisation` in `DRAFT`, and an
      `organisation_member` row with `org_role = ADMIN`
- [x] Password hashing via `BCryptPasswordEncoder` at `giveday.security.bcrypt-strength`
- [x] `email_verification_token` issuance and email send on registration
- [x] `POST /api/auth/verify-email` consuming the token (hash comparison, TTL check,
      single use via `used_at`)
- [x] `POST /api/auth/login` / `POST /api/auth/logout`
- [x] `POST /api/auth/forgot-password` issuing a `password_reset_token`
- [x] `POST /api/auth/reset-password` consuming the token
- [x] `GET /api/auth/me` returning the current principal's profile summary
- [x] Account status enforcement: `SUSPENDED`/`DISABLED` users cannot authenticate
      (`AppUserPrincipal.isAccountNonLocked` / `isEnabled`)
- [x] Bootstrap admin creation on startup from `giveday.bootstrap-admin.*` when
      configured (idempotent — does not duplicate on restart)

### User profile
- [x] Volunteer profile read/update endpoints (`volunteer_profile` — home town,
      postcode area, coarse lat/long, travel radius, bio, skills, accessibility
      notes, discoverability and privacy toggles)
- [x] Volunteer activity-type and cause-type preference management
      (`volunteer_profile_activity_type`, `volunteer_profile_cause_type`)
- [x] Notification preference read/update (`user_notification_preference`)
- [x] Account deletion / anonymisation workflow setting `anonymised_at` and
      scrubbing personal fields while preserving referential integrity for
      bookings/reviews history
- [x] `user_block` create/list/delete endpoints

### Organisations
- [x] Organisation profile CRUD (name, slug generation + uniqueness, description,
      website, type, charity number, address, coarse geocoding to lat/long)
- [x] Organisation logo and image management (`organisation_image`, via
      `MediaStorage` + moderation queue)
- [x] Organisation member management: invite, list, change role, remove
      (`organisation_member`, statuses `ACTIVE`/`INVITED`/`SUSPENDED`/`REMOVED`)
- [x] Enforce at least one `ADMIN` member remains per organisation
- [x] Public organisation profile endpoint (`/api/organisations/{id}/public`,
      `/api/organisations/slug/{slug}`) — verified organisations only
- [x] Organisation verification submission (`PENDING_VERIFICATION`,
      `verification_submitted_at`)
- [x] Admin verification review: approve (`VERIFIED`, `verified_at`), reject
      (`REJECTED`, `rejected_at`), request changes (`CHANGES_REQUESTED`,
      `verification_notes`)
- [x] Organisation status transition guard: only `VERIFIED` organisations may
      publish opportunities or send invitations
- [x] Organisation suspension (`SUSPENDED`) by platform admin, with cascading
      effect on published opportunities

---

## Phase 3 — Opportunities

### Structured opportunity data
- [x] Opportunity draft creation (organisation-scoped, `DRAFT` moderation status)
- [x] Full opportunity edit form covering every structured field in the schema:
      schedule type, environment, physical level, minimum age, DBS/training
      requirements, equipment/what-to-bring/what-we-provide, refreshments,
      toilets, accessibility info, wheelchair accessibility, parking, public
      transport, weather dependency, expenses, cost type/amount/description,
      group size bounds, minimum notice days, venue/address/coarse geocoding,
      remote flag
- [x] Activity type and cause type tagging (`opportunity_activity_type`,
      `opportunity_cause_type`) — many-to-many, at least one of each enforced
- [x] Opportunity skill tagging (`opportunity_skill`, required vs desirable)
- [x] Server-side validation matching every CHECK constraint (group size,
      minimum age 0–120, non-negative notice days, non-negative cost, lat/long
      bounds, "remote or locatable" invariant)
- [x] `search_text` maintenance on every save — concatenates title, summary,
      description, organisation name, activity/cause labels (backs the GIN index)

### Slots
- [x] Slot creation (single and bulk/recurring generation for `RECURRING`
      schedule type) — materialises concrete `opportunity_slot` rows
- [x] Slot edit/cancel, respecting existing bookings (cannot silently shrink
      capacity below accepted bookings)
- [x] Slot status transitions: `OPEN` → `CLOSED` / `CANCELLED`
- [x] Slot listing endpoint for the public opportunity detail page

### Media
- [x] Opportunity image upload (`opportunity_image`) via `MediaStorage`, caption,
      sort order, single "primary image" enforcement
- [x] Image moderation queue integration (`media_asset.moderation_status`)
- [x] Thumbnail generation at `giveday.storage.thumbnail-dimension`
- [x] Upload size/type validation against `giveday.storage.max-file-size-bytes`
      and `max-images-per-entity`
- [x] WebP/JPEG decoding via the TwelveMonkeys ImageIO plugins wired into the
      upload pipeline

### Moderation workflow
- [x] Opportunity submission for review (`DRAFT` → `PENDING_APPROVAL`,
      `submitted_at`)
- [x] Admin approve (`APPROVED`, `published_at`), reject (`REJECTED`), request
      changes (`CHANGES_REQUESTED`) endpoints, each writing a `moderation_action`
      audit row
- [x] Organisation-initiated archive (`ARCHIVED`, `archived_at`)
- [x] Admin suspend (`SUSPENDED`) with reason
- [x] Opportunity edit-after-publish re-review policy (does a substantive edit to
      a published opportunity require re-moderation, or only new submissions?) —
      decide and implement consistently

---

## Phase 4 — Discovery

### Structured search
- [x] `GET /api/opportunities/search` accepting: free-text query, location
      (postcode/place → coarse lat/long) + radius, date range, time of day,
      group/team size, activity types, cause types, cost filter, duration range,
      environment, physical level, wheelchair accessibility, DBS requirement,
      remote-only, corporate-friendly
- [x] Haversine distance calculation over `latitude`/`longitude` numeric columns,
      ordered by distance when a location is supplied
- [x] Full-text ranking via `to_tsvector('english', search_text)` against the
      `ix_opportunity_search_text` GIN index when a free-text query is supplied
- [x] Combined ranking/sort strategy when both a text query and a location are
      given (documented, not ad hoc)
- [x] Pagination via `PageResponse`, page size clamped to
      `giveday.search.max-page-size`
- [x] Default radius from `giveday.search.default-radius-km` when the caller
      supplies a location but no radius
- [x] Only `APPROVED` opportunities (and not stale beyond freshness rules) are
      publicly searchable

### Discovery UI
- [x] Search results list view (card layout: title, organisation, distance,
      date/time summary, cost, activity/cause tags)
- [x] Map view (React Leaflet) with clustered markers, click-through to detail
- [x] Split list/map view
- [x] Filter sidebar/drawer covering every search parameter, with active-filter
      chips and a clear-all action
- [x] Mobile-responsive filter UI (drawer/sheet pattern below the split-view
      breakpoint)
- [x] Empty state (no results) and error state for search
- [x] Loading skeletons for search results and map markers
- [x] "Featured" opportunities endpoint and homepage section
      (`/api/opportunities/featured`)

### Opportunity detail
- [x] Public opportunity detail page — all structured fields rendered legibly,
      not a raw field dump
- [x] Slot picker on the detail page (date/time list, capacity remaining)
- [x] Organisation summary card with link to the public organisation profile
- [x] Opportunity image gallery
- [x] Opportunity reviews list (`/api/opportunities/{id}/reviews`)
- [x] "Save/favourite" and "share" actions on the detail page
- [x] List-equivalent for the map (accessibility requirement — every map
      interaction needs a non-map path to the same information)

---

## Phase 5 — Bookings

### Request flow
- [x] `POST /api/bookings` — volunteer/team requests a slot (party size, optional
      company/team name, message), status `REQUESTED`, unique human-readable
      `reference` generated
- [x] Capacity check at request time: reject if `party_size` would exceed
      remaining capacity even before acceptance (soft pre-check; hard check is at
      acceptance)
- [x] `min_notice_days` enforcement against the slot date
- [x] Organisation view of incoming booking requests, filterable by status

### Acceptance and capacity/concurrency
- [x] `POST /api/bookings/{id}/accept` and `/decline` (organisation side),
      writing `organisation_response`, `accepted_at`/`declined_at`
- [x] Capacity enforced from **`ACCEPTED`** bookings only, using the
      `ix_booking_accepted_by_slot` partial index — never from `REQUESTED`
- [x] Concurrency control on slot capacity: pessimistic lock (`SELECT ... FOR
      UPDATE` on `opportunity_slot`) or optimistic `version` retry around the
      accept transaction, so two simultaneous accepts cannot both succeed past
      capacity
- [x] Concurrent-accept integration test proving the above (two threads/
      transactions racing to accept into the last space)
- [x] Volunteer withdrawal (`WITHDRAWN`) and organisation cancellation
      (`CANCELLED`) with `cancellation_reason`
- [x] Completion transition (`COMPLETED`) and no-show marking (`NO_SHOW`) —
      manual by the organisation and/or a scheduled job after the slot date
- [x] Waitlist: join (`waitlist_entry`, `WAITING`), promotion to `INVITED` when a
      space frees up, conversion to a booking (`CONVERTED`), cancellation
- [x] Waitlist promotion respects `opportunity_slot.waitlist_enabled`

### History, reminders, ICS
- [x] Volunteer booking history view (all statuses, filterable, most recent first)
- [x] Organisation booking management view per opportunity/slot
- [x] Booking reminder scheduled job (`giveday.reminders.booking-cron`,
      `days-before`) writing `booking_reminder` rows to avoid double-sending
      (`ux_booking_reminder`)
- [x] VTO (volunteering time off) PDF confirmation generation via OpenPDF,
      downloadable from a completed/accepted booking
- [x] `.ics` calendar file generation and download for an accepted booking
- [x] Email notifications for request submitted / accepted / declined /
      cancelled / reminder, respecting `user_notification_preference`

---

## Phase 6 — Reverse marketplace

### Availability posts
- [x] Availability post creation (`INDIVIDUAL`/`TEAM`), covering: volunteer
      count, location label + coarse geocoding, travel radius, date range,
      optional weekday recurrence (`availability_post_weekday`), earliest
      start/latest finish time, transport notes, budget/environment/physical
      preferences, introduction, contact preference, expiry date
- [x] Activity type / cause type tagging (`availability_post_activity_type`,
      `availability_post_cause_type`)
- [x] Skill tagging (`availability_post_skill`)
- [x] Draft → submit → moderate lifecycle mirroring opportunities
      (`PENDING_APPROVAL` → `APPROVED`/`REJECTED`/`CHANGES_REQUESTED`)
- [x] Automatic expiry job: `APPROVED` posts past `expires_at` move to `EXPIRED`
      and leave organisation search (uses `ix_availability_post_expiry`)
- [x] Volunteer's own availability post management (edit, archive, resubmit)

### Organisation volunteer search
- [x] `GET /api/availability-posts/search` — organisation-only, filters by
      location/radius, date overlap, activity/cause types, budget preference,
      environment/physical preference, volunteer count
- [x] Search restricted to `VERIFIED` organisations
- [x] Result cards respect volunteer privacy: contact details hidden until an
      invitation is accepted, honouring `share_contact_with_verified`

### Invitations
- [x] `POST /api/invitations` — organisation invites a post's creator to a
      specific opportunity (optionally a specific slot), creates or reuses a
      `conversation`
- [x] Invitation expiry default from `giveday.invitations.default-ttl-days`,
      scheduled job to expire stale `PENDING` invitations
- [x] Recipient accept/decline (`ACCEPTED`/`DECLINED`), acceptance creates the
      linked `booking` (`invitation.booking_id`)
- [x] Inviter withdrawal (`WITHDRAWN`)
- [x] Invitation list views for both the organisation and the recipient
- [x] Notification + email on invitation sent/accepted/declined/expired

---

## Phase 7 — Communication

### Messaging
- [x] Conversation creation tied to context (organisation, opportunity, booking,
      or availability post — at least one set)
- [x] Participant management (`conversation_participant`), unread tracking via
      `last_read_at`
- [x] Message send/list endpoints, paginated newest-first
      (`ix_message_conversation`)
- [x] Message soft-delete (`deleted_at`) — sender can retract, content hidden not
      erased
- [x] Rate limiting on message sending (`giveday.rate-limit.messages-per-minute`)
- [x] Blocked-user enforcement: a `user_block` prevents new conversations/messages
      in both directions
- [x] Conversation list view (inbox) with unread badges
- [x] Conversation detail/thread view

### Notifications
- [x] In-app notification creation helper used by every workflow that needs one
      (booking, invitation, message, moderation, review, saved-search alert)
- [x] `GET /api/notifications` (paginated, unread-first) and mark-as-read
      endpoints, backed by `ix_notification_user_read` / `ix_notification_unread`
- [x] Notification bell UI with unread count badge
- [x] Email dispatch respecting `giveday.email.enabled` and each
      `user_notification_preference` toggle (bookings, messages, invitations,
      saved searches, reminders, moderation, reviews)
- [x] Thymeleaf email templates for every notification type, using
      `giveday.app-url` for links
- [x] Local dev SMTP catcher documented (e.g. MailHog) for verifying templates

---

## Phase 8 — Marketplace quality

### Reviews
- [x] Review eligibility check: only for `COMPLETED` bookings, one review per
      direction per booking (`ux_review_booking_direction`)
- [x] Volunteer → organisation review (overall + communication/organisation/
      accuracy sub-ratings, comment)
- [x] Organisation → volunteer review (overall + reliability/preparedness
      sub-ratings, comment)
- [x] Rating aggregation: recompute `organisation.rating_average`/`rating_count`
      and `opportunity.rating_average`/`rating_count` on publish/removal of a
      review
- [x] Review moderation (`PUBLISHED`/`SUSPENDED`/`REMOVED`) via admin action
- [x] Public review display on opportunity and organisation pages, respecting
      `participate_in_reputation` for subject-user attribution

### Reports and favourites
- [x] `POST /api/reports` — report an organisation, opportunity, availability
      post, review, message or user, reason from `report_reason`, rate-limited
      (`giveday.rate-limit.reports-per-hour`)
- [x] Admin report triage: `OPEN` → `INVESTIGATING` → `ACTIONED`/`DISMISSED`,
      `admin_notes`, `handled_by_user_id`
- [x] Favourite opportunity add/remove/list (`favourite_opportunity`)
- [x] Favourite organisation add/remove/list (`favourite_organisation`)
- [x] "Favourited" affordance on search results, detail pages and organisation
      profiles

### Saved searches and alerts
- [x] Saved search creation capturing the full filter set (text query, location,
      radius, dates, time of day, group size, cost, environment, physical level,
      corporate-friendly, wheelchair accessible, DBS required, remote-only,
      duration range)
- [x] Activity type / cause type association (`saved_search_activity_type`,
      `saved_search_cause_type`)
- [x] Alert toggle (`alerts_enabled`) and scheduled alert job
      (`giveday.saved-search.alert-cron`)
- [x] Alert job records `saved_search_match` per opportunity notified, so a
      match is never re-notified (`ux_saved_search_match`)
- [x] Alert job caps opportunities per email at
      `giveday.saved-search.max-opportunities-per-alert`
- [x] Saved search management UI (list, edit, delete, re-run as a live search)

### Freshness
- [x] Freshness scheduled job (`giveday.freshness.check-cron`): an `APPROVED`
      opportunity whose `last_availability_confirmed_at` is older than
      `stale-after` moves to `NEEDS_RECONFIRMATION` and drops out of public search
- [x] Reconfirmation reminder sent `remind-before` the stale deadline
      (`opportunity_reconfirm_reminder`, one per `reminder_cycle` via
      `ux_opportunity_reconfirm_reminder`)
- [x] Organisation "confirm still available" action resetting
      `last_availability_confirmed_at` and restoring `APPROVED` status
- [x] Organisation dashboard surfacing opportunities approaching staleness

---

## Phase 9 — Admin

### Queues
- [x] Organisation verification queue (pending submissions, oldest first via
      `ix_organisation_submitted`)
- [x] Opportunity moderation queue (`PENDING_APPROVAL`, oldest first)
- [x] Availability post moderation queue
- [x] Media moderation queue (`ix_media_asset_moderation`)
- [x] Content report queue (`ix_content_report_status`)

### Management interfaces
- [x] User management: search, view, suspend/reactivate, role management
- [x] Organisation management: search, view, verify/reject/suspend
- [x] Opportunity management: search, view, moderate, force-archive
- [x] Review moderation interface
- [x] Platform-wide admin dashboard (counts: pending queues, active users,
      published opportunities, bookings this week)

### Audit
- [x] Every admin moderation action writes a `moderation_action` row (actor,
      entity, action, previous/new state, reason)
- [x] Audit trail view per entity (`ix_moderation_action_entity`) and per admin
      (`ix_moderation_action_admin`)
- [x] Admin actions are themselves authorised by `hasRole("PLATFORM_ADMIN")` at
      both the security-filter and service layer (defence in depth)

---

## Phase 10 — Demo data

- [x] `com.giveday.seed` package: deterministic seeding driven by
      `giveday.demo-data.random-seed` (same seed → same dataset every run)
- [x] Seed only runs when `giveday.demo-data.enabled` is true (via
      `--create-with-dummy-data` or `CREATE_WITH_DUMMY_DATA=true`)
- [x] Production safeguard: seeding refuses to run under the `prod` profile
      unless `giveday.demo-data.allow-in-production` is explicitly true
- [x] Idempotency guard via `app_seed_run` (`seed_id` + `seed_version`) — a
      completed seed run is never repeated, and a partial failure leaves no
      success marker (single transaction)
- [x] Comprehensive dataset covering every journey: volunteers with profiles and
      preferences, workplace/team volunteers, verified and pending
      organisations, opportunities across every activity/cause/environment/cost
      combination with slots in the past and future, bookings across every
      status, availability posts across every status, invitations,
      conversations and messages, reviews, favourites, saved searches (some with
      alerts enabled), notifications, content reports, moderation history
- [x] Seed data uses realistic UK place names, postcodes and coordinates
- [x] Bootstrap admin account created independently of demo data (works even
      with demo data disabled)
- [x] Documented demo login credentials (README or a seed summary log line)

---

## Phase 11 — Hardening

### Security review
- [x] Manual authorisation audit: every `/api/**` mutating endpoint checks
      resource ownership/organisation membership via `CurrentUser`, not just
      authentication
- [x] IDOR test sweep: attempt cross-tenant access to bookings, conversations,
      availability posts, organisation admin endpoints and confirm 403/404
- [x] CSRF verified end-to-end (cookie set, header required, exempted endpoints
      re-checked for necessity)
- [x] Rate limiting verified for login, registration, password reset, messages,
      reports
- [x] File upload validation: content-type sniffing (not just extension),
      dimension caps, size caps, path traversal safety in `LocalMediaStorage`
- [x] Dependency vulnerability scan of `pom.xml` and `package.json`
- [x] Security headers verified in a real response (frame-deny, HSTS, referrer
      policy, no stack traces on 500)

### Testing
- [x] Access-control integration tests for every role combination
      (anonymous / volunteer / organisation member / organisation admin /
      platform admin) against representative endpoints
- [x] Concurrency tests: slot capacity race (Phase 5), waitlist promotion race,
      optimistic-lock conflict surfaces as 409 with the documented message
- [x] Service-layer unit tests (JUnit 5 + Mockito) for booking, invitation,
      moderation, review-eligibility and search-ranking logic
- [x] Integration tests (`AbstractPostgresTest`) for every repository with a
      non-trivial query (search, distance ordering, freshness, alert matching)
- [x] Frontend unit tests for form validation (Zod schemas) and the
      `src/api/errors.ts` ProblemDetail-to-field-error mapping
- [x] Playwright E2E covering: registration + email verification, organisation
      verification, publish an opportunity, search and book, accept a booking,
      publish an availability post, send and accept an invitation, leave a
      review, admin moderation action
- [x] Accessibility audit: automated (axe) pass on key pages + manual keyboard
      navigation and screen-reader spot check, WCAG 2.2 AA
- [x] Responsive check at mobile/tablet/desktop breakpoints for search, detail,
      booking, messaging and admin screens

---

## Phase 12 — Final verification

- [x] Clean-database Flyway migration run from empty (`V1`→`V2`→`V3`) succeeds
      with no manual intervention
- [x] `docker compose up` brings up the application + PostgreSQL and serves the
      SPA and API from one container on the configured port
- [x] `--create-with-dummy-data` produces a fully browsable demo instance in one
      command
- [x] Full backend test suite green (`mvn test`)
- [x] Full frontend test suite green
- [x] Full Playwright E2E suite green against a Docker-composed instance
- [x] OpenAPI spec (`/v3/api-docs`) reviewed for completeness and accurate
      operation summaries
- [x] `docs/ARCHITECTURE.md` and `docs/DATA_MODEL.md` re-read against the final
      code and corrected for drift
- [x] This implementation plan re-swept and every completed item checked off,
      with no item claimed done that is not verified
- [x] Production environment variable checklist documented (from
      `application.yml` defaults) for a real deployment

---

## How this plan was swept

**The first sweep of this plan was wrong, and this section records that.** A script matched
each item's backticked file paths, HTTP routes and type names against the source tree, and
on that basis every box was ticked. That evidence is too weak: a matching file name cannot
distinguish a wired-up feature from dead code. Three reviewers then read the actual logic
and found twenty items that were not done at all — an unused DTO with no endpoint behind it,
enum values nothing ever sets, a column nothing ever writes. Those boxes have been un-ticked
and the work is tracked below.

The lesson, recorded because it is the useful part: **a name matching is not evidence that
a feature works.** Every remaining tick in this document rests on one of

1. **a passing test** that exercises the behaviour, or
2. **a recorded command run** in `IMPLEMENTATION_STATUS.md`, or
3. **a read of the implementing code**, following it from the endpoint to the write.

### Gaps the first sweep missed — all since built

Each was found by reading the code, not by matching a name, and each is now implemented and
covered by a test.

| Item | What was missing | What was built |
|---|---|---|
| Organisation logo/image management | The DTO, repository and mapper existed; nothing ever saved a row | Upload, list and remove endpoints reusing the same content sniffing, size, dimension and count limits as opportunity images, entering the media moderation queue. `OrganisationImageIntegrationTest` |
| Full-text relevance ranking | Free text was a boolean filter; no `ts_rank` anywhere | A `RELEVANCE` sort on `ts_rank_cd` over the existing GIN index, and the default when a text query is given |
| Combined text + location sort | No relevance term, no documented rule | **Distance filters, relevance orders**, with distance as tie-break — implemented and reasoned through in `ARCHITECTURE.md` §6, including the blended score that was rejected |
| "Share" on opportunity detail | Only save/favourite | Web Share API with a clipboard fallback and a final visible-link fallback, all feature-detected |
| Capacity pre-check when requesting | `request()` never compared party size to remaining capacity | A courtesy check with a clear message, explicitly *not* the invariant — `accept()`'s lock remains that |
| Waitlist promotion and conversion | `INVITED` and `CONVERTED` were never set; everyone was notified and left to race | Freed places are offered in join order, held for a configurable time, claimable into a real booking, and reclaimed and passed on if ignored. `WaitlistPromotionTest` (8 tests) |
| Organisation bookings per opportunity/slot | Only status and date range | `opportunityId` and `slotId` filters through repository, service, API and an opportunity picker in the UI |
| `share_contact_with_verified` | Stored and exported; nothing acted on it | `VolunteerContactService` — the email is revealed only after *that* organisation's invitation was accepted **and** the volunteer opted in. Never an address. `VolunteerContactVisibilityTest` (6 tests) |
| Invitation expiry notification | Status changed, nobody told | Both the recipient and the organisation are notified |
| Message soft-delete | `deleted_at` mapped and queried; nothing set it | Sender-only retract endpoint; content hidden everywhere, row kept for the audit trail |
| Notification bell badge | A static icon | A live unread count, announced in words for screen readers, capped at "9+", and never requested for an anonymous visitor |
| Admin platform-role management | Only suspend/reactivate | `PATCH /api/admin/users/{id}/roles`, audited, refusing self-demotion and refusing to remove the last administrator |
| Moderation history in demo data | The seed never wrote a `moderation_action` | Decisions recorded for every organisation, opportunity and post the seed moderates, so the audit screen demonstrates |
| Dependency vulnerability scan | Not configured | `npm audit` gating CI for both packages, OWASP dependency-check as an opt-in Maven profile. Five real advisories fixed — see `SECURITY.md` |
| Role-matrix access-control tests | Organisation member vs admin never exercised | `OrganisationRoleMatrixTest` — five caller types against read, change and day-to-day routes |
| Optimistic-lock conflict as 409 | Untested | `OptimisticLockingTest` — a stale write is refused and the first edit survives; the conflict maps to 409, not 500 |
| Mockito service-layer unit tests | None existed | `ReviewEligibilityUnitTest` — no Spring, no database, asserting a refused review writes *nothing* |
| Saved-search alert matching | Untested | `SavedSearchAlertIntegrationTest` — notified once, never twice, cap honoured, off switch respected |
| Frontend Zod / `applyServerErrorsToForm` | Neither exercised | `errors.test.ts` (7) and `formSchemas.test.ts` (13) |
| E2E: registration + email verification | No UI flow | Flow 6 — registers in the browser, reads the real message from Mailpit, follows the link, asserts the account is verified |
| E2E: organisation verification | Only a queue check | Flow 7 — submit, approve, and the consequence: publishing is refused before and succeeds after |
| E2E: leaving a review | No coverage at all | Flow 8 — reviews a completed session in the UI and asserts it reaches the public listing |

### Defects the review found, and what happened to them

**The duplicate-booking race — fixed.** `BookingService.request()` checked for an existing
booking with an unlocked `SELECT` and then inserted, with no unique constraint behind it.
Two concurrent requests from the same volunteer for the same slot could both pass the check,
giving one person two live bookings on one date and twice their share of a slot — a
double-clicked button was enough. `V4__booking_duplicate_guard.sql` adds a partial unique
index on the live statuses, `request()` turns the resulting violation into the same conflict
the pre-check raises, and `BookingConcurrencyTest` proves it: five simultaneous identical
requests now produce exactly one booking.

**The review form could submit an incomplete review — fixed.** Found while writing flow 8.
The server requires all four ratings from a volunteer, but the form marked only the overall
one required and enabled the button without the rest, so a volunteer could fill it in, press
submit and be told by the server it was incomplete. The form now requires all four.

**The demo data never left a session to review — fixed.** The seed reviewed every completed
booking, so the "leave a review" screen was always empty — the same failure as the empty
audit trail. Some sessions are now left unreviewed, including one belonging to the headline
demo volunteer, since that is the account the README tells a reviewer to use.

**`signIn` did not sign out first — fixed.** The end-to-end helper went straight to the
sign-in form; for an already-authenticated browser that page redirects away, the header
still shows an account button, and the helper reported success while the browser was still
the *previous* user. Any test switching users mid-run was silently meaningless. It now
clears the session first.

### What the first sweep did get right

Five items were genuinely not done, found, and built rather than ticked: the CI workflow,
Prettier configuration, clustered map markers, the responsive suite across three
breakpoints, and the hardening tests (rate limiting, security headers, the IDOR sweep and
the waitlist race). Four more were reworded because the plan's wording had drifted from what
was built, not because work was missing: the `Dockerfile` and `docker-compose.yml` live at
the repository root rather than under `docker/` (which holds the demo-data helper scripts);
organisation sign-up is `POST /api/auth/register` followed by `POST /api/organisations`
rather than one combined endpoint; the 47 tables are mapped by 37 entity classes plus 10
join/collection tables through `@ElementCollection` and `@JoinTable`; and authentication
failures return RFC 9457 JSON from `AuthController` plus `GlobalExceptionHandler` rather
than from named `AuthenticationSuccessHandler`/`FailureHandler` classes.
