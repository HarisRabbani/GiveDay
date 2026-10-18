# Assumptions and engineering decisions

Where the specification left a detail genuinely open, this records the choice made and
why. Decisions favour simplicity, security, maintainability and relational modelling, in
that order, and stay consistent with the agreed architecture.

## Platform and versions

- **Java 21 (LTS) with Spring Boot 3.3.5.** The specification asked for Java 21 unless
  there was a compelling reason otherwise; there was not. Versions are pinned in
  `backend/pom.xml`.
- **PostgreSQL 16** for both runtime and Testcontainers-backed integration tests.
- The build machine had only JDK 11 installed, so a portable Temurin JDK 21 was
  provisioned at `C:\Users\Haris\tools\jdk21\jdk-21.0.12.1+1`. Maven must be invoked
  with `JAVA_HOME` pointing at it. The Docker build is unaffected — it uses
  `maven:3.9-eclipse-temurin-21`.

## Identity and sessions

- **Server-side `HttpSession` with a `GIVEDAY_SESSION` cookie.** No JWT, and nothing in
  `localStorage`. Because the production topology is a single application container, an
  in-memory session store is sufficient and avoids introducing Redis. A multi-instance
  deployment would need a shared session store; that is a deliberate V1 boundary.
- **BCrypt at strength 12** by default (configurable via `BCRYPT_STRENGTH`). Argon2 would
  also have been acceptable; BCrypt is built into Spring Security with no extra
  dependency. Tests drop the cost to 4 for speed.
- **Email is unique case-insensitively**, enforced by a functional unique index on
  `lower(email)` rather than by lowercasing on write, so the address a user typed is
  preserved for display.
- **Account enumeration**: login, registration, password reset and email verification all
  return the same response whether or not the account exists.
- Verification and password-reset tokens are stored only as **SHA-256 hashes**, are
  single-use, and expire (48h and 2h respectively, both configurable).

## CSRF for a single-page application

The `XSRF-TOKEN` cookie is readable by JavaScript and echoed back in the `X-XSRF-TOKEN`
header. `POST /api/auth/login` and `POST /api/auth/register` are exempt from CSRF because
a caller cannot hold a token before they have a session; both are rate limited instead.

## Geography and search

- **No PostGIS.** Latitude and longitude are plain `numeric(9,6)` columns. Radius search
  uses an indexed bounding-box pre-filter followed by a Haversine distance calculation.
  This is accurate and fast at the scale GiveDay targets.
- **No Elasticsearch.** Free-text search uses a PostgreSQL GIN index over
  `to_tsvector('english', search_text)`. `opportunity.search_text` is a denormalised
  column the application refreshes whenever an opportunity is saved; it concatenates the
  title, summary, description, organisation name and activity/cause labels. Keeping it as
  a maintained column (rather than a trigger or a generated column) means the search
  document is defined in one place in Java and is easy to reason about.
- **Geocoding is offline.** A bundled gazetteer (`backend/src/main/resources/uk-locations.csv`)
  maps UK town names and postcode areas to approximate centroids, so typing "Manchester"
  or "M1 4BT" centres a radius search without calling an external service. Coordinates are
  town-centre approximations and are never presented as a precise address. If a location
  cannot be resolved, search runs without a distance filter rather than returning nothing.

## Availability and booking

- **Slots are materialised rows, not recurrence rules.** The organisation UI offers a
  recurrence-style generator ("every Wednesday between X and Y, 10:00-15:00, capacity 6"),
  but the backend expands it into individual `opportunity_slot` records. Search then
  filters on real rows, which keeps date queries simple and indexable.
- **Capacity is derived, not stored.** Remaining capacity is computed as slot capacity
  minus the sum of `party_size` across `ACCEPTED` bookings. A `REQUESTED` booking consumes
  nothing. Acceptance takes a pessimistic write lock on the slot row, so two concurrent
  acceptances cannot overbook.
- Slot times are **local UK wall-clock times** (`date` + `time` columns). Volunteering
  happens at a place, and "09:00" means 09:00 there. Conversion to UTC happens only when
  generating `.ics` files.
- **One organiser account per booking.** Additional attendees are a party-size number, not
  accounts. Recording individual attendees is out of scope for V1.

## Moderation

- A **material edit to an approved opportunity returns it to `PENDING_APPROVAL`**, so it
  temporarily leaves public search. The specification explicitly permits this for V1; the
  UI states it clearly before the edit is saved. "Material" means the fields a volunteer
  would make a decision on (title, summary, description, location, cost, requirements,
  age, group size, environment, physical level); it does not include slot management or
  availability reconfirmation, which would otherwise make routine upkeep painful.
- **Freshness**: `last_availability_confirmed_at` older than 90 days (configurable) moves
  an approved opportunity to `NEEDS_RECONFIRMATION` and removes it from public search. A
  reminder is sent 14 days before that point. One "Confirm availability is still accurate"
  action resets the clock.

## Privacy

- Volunteer location is stored **coarsely**: a town name, a postcode area, and approximate
  coordinates. A residential address is never collected or published.
- Volunteer contact details are never exposed by default. A volunteer opts in per
  preference, and organisations only ever see them through an established booking or an
  accepted invitation.
- **Account deletion anonymises rather than hard-deletes** where booking and audit
  integrity must survive: the user row is retained with its personal fields cleared and
  `anonymised_at` set, so an organisation's historical attendance records and the
  moderation audit trail remain coherent.
- Organisation-to-volunteer reviews are private reputation, visible only to verified
  organisations, and only where the volunteer has opted into discovery/reputation.

## Media

- Uploads are stored on a **configured local filesystem path** behind a `MediaStorage`
  interface. No S3 SDK is pulled in; the interface is narrow and key-based so another
  implementation could be added later.
- Format is decided by **inspecting magic bytes**, never the filename or the declared
  content type. Every accepted image is decoded and re-encoded, which strips EXIF and
  guarantees the stored bytes really are an image. Storage keys are generated from random
  bytes and validated against a strict pattern on read, so user input never forms a path.
- JPEG/PNG/WebP are accepted on input. Output is PNG when the source was a PNG with an
  alpha channel, otherwise JPEG. A thumbnail is generated alongside every image.

## Notifications and email

- **In-app notifications are always created; email is opt-out per category.**
  `NotificationType` carries the preference category that governs its email, so adding an
  event cannot accidentally bypass a user's preferences.
- One parameterised Thymeleaf template renders every email. All interpolation uses
  `th:text`, so user-supplied content cannot inject markup.
- Email failure is logged and swallowed — it never rolls back the business transaction
  that triggered it.

## Messaging

REST plus client polling, as the specification permits. No WebSocket infrastructure: the
unread-count and conversation-refresh cadence does not justify it, and it would complicate
the single-container deployment.

## Rate limiting

An in-process fixed-window limiter. The deployment is a single application container, so a
shared store would be unnecessary infrastructure. Limits are per-endpoint-class and
configurable.

## Reference data

Activity types, cause types, physical levels and report reasons are database rows inserted
by Flyway (`V2`), with fixed UUID literals so that demo seeding and tests can reference a
row without a lookup. Single-valued reference attributes (physical level, report reason)
are varchar foreign keys to the reference table's `code`; multi-valued ones use join
tables.

## Decisions taken while integrating

These came out of running the assembled system rather than from reading the specification.

- **Health does not depend on SMTP.** Spring Boot's mail health indicator reports DOWN
  whenever the mail server is unreachable, which would have taken a perfectly functional
  instance out of the load balancer and failed the Docker healthcheck. Email is best-effort
  and already fails soft, so `management.health.mail.enabled` is `false`.
- **Session rotation only rotates an existing session.** `changeSessionId()` throws when
  there is no session yet, which is the normal case for a client's first request. Sign-in
  therefore creates a session when none exists and rotates one when it does; both paths end
  with an id an attacker cannot have planted.
- **Nullable filter parameters are cast explicitly.** PostgreSQL cannot infer the type of a
  bare `NULL` bind parameter, so `(:q is null or lower(x) like concat('%', :q, '%'))` fails
  at runtime with `function lower(bytea) does not exist` — but only when the value really is
  null. Every occurrence of such a parameter is wrapped in `cast(:q as String)`, and
  `NullableFilterQueryTest` exercises each of those queries with the filter absent.
- **DTOs copy lazy collections.** Handing Jackson a live Hibernate collection serialises it
  after the transaction has closed. Mapping copies (`Set.copyOf(...)`) instead.
- **The bootstrap administrator is empty by default.** `.env.example` ships it blank.
  Pre-setting it to `admin@giveday.local` made the bootstrap runner and the demo seed fight
  over the same account. The seed additionally adopts an existing account at that address
  rather than inserting a second one.
- **Integration tests can use an external PostgreSQL.** Testcontainers remains the default,
  but `GIVEDAY_TEST_DB_URL` points the suite at an already-running server, creating a
  uniquely named throwaway database per JVM and dropping it afterwards. Some
  Docker-on-Windows setups do not expose a daemon endpoint Testcontainers can discover, and
  a developer should not be blocked from running the suite by that. Either way the tests run
  against real PostgreSQL 16 from an empty schema; H2 is never used.
- **Required fields are marked outside the `<label>` element.** Putting the asterisk inside
  made the control's accessible name "Email address*". The asterisk is now a sibling marked
  `aria-hidden`, and `aria-required` carries the actual signal.

## Demo data

- Enabled only by `--create-with-dummy-data` or `CREATE_WITH_DUMMY_DATA=true`, never by
  default. Refuses to run under the `prod` profile unless `ALLOW_DUMMY_DATA_IN_PRODUCTION=true`
  is also set.
- Idempotency is tracked in `app_seed_run` by seed id. The marker row is written inside the
  same transaction as the data, so a partial failure leaves no false success marker.
- Dates are generated relative to an injected `Clock`, so the dataset stays useful whenever
  it is started. A fixed random seed keeps generation deterministic.
- Images are generated locally as simple placeholder rasters; no external image URLs and no
  third-party copyrighted content.
