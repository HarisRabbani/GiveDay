# Security

This document describes the controls actually implemented in GiveDay, where they live in
the code, and what an operator must configure for a production deployment. It is a
description of working behaviour, not a statement of intent.

---

## Threat model in brief

GiveDay is a public marketplace where strangers arrange to meet and work together. The
assets worth protecting are:

1. **Volunteer personal data** — names, email addresses, telephone numbers and, critically,
   *where people are and when they are available*. A volunteering availability post is,
   by its nature, a statement about a person's movements.
2. **Account integrity** — an attacker taking over an organisation account could publish
   fraudulent opportunities and lure volunteers to a location.
3. **Marketplace trust** — verification badges, reviews and moderation decisions must not
   be forgeable.
4. **Availability** — a small deployment should not be trivially exhausted by automated
   abuse of login, registration or messaging.

The main adversaries assumed are unauthenticated internet attackers, authenticated users
attempting to reach resources belonging to others (IDOR), and users posting hostile content
intended to execute in another user's browser.

---

## Authentication

**Session cookies, not tokens in browser storage.**

| Property | Value | Where |
|---|---|---|
| Cookie name | `GIVEDAY_SESSION` | `application.yml` |
| `HttpOnly` | `true` | `application.yml` |
| `Secure` | `COOKIE_SECURE`, forced `true` under the `prod` profile | `application.yml` |
| `SameSite` | `Lax` | `application.yml` |
| Timeout | `SESSION_TIMEOUT`, default 12h | `application.yml` |

- The production React build is served by the same Spring Boot application, so the whole
  system is **same-origin**. No cross-site cookie relaxation is needed.
- **Session fixation** is prevented by rotating the session id on authentication
  (`ChangeSessionIdAuthenticationStrategy`, plus `sessionFixation().changeSessionId()` in
  `SecurityConfig`).
- **Logout** invalidates the session, clears the security context and deletes the cookie
  (`SecurityConfig.logout`).
- Long-lived JWTs are deliberately **not** used, and nothing authentication-related is ever
  written to `localStorage` or `sessionStorage`.

### Passwords

- Hashed with **BCrypt**, cost factor `BCRYPT_STRENGTH` (default **12**).
- Minimum length enforced by Bean Validation *and* re-checked server side.
- A password is never logged, never returned by an API, and never included in an email.

### Account enumeration

Registration, login, password reset and verification resend all return the **same response
shape and status** whether or not the account exists:

- `DaoAuthenticationProvider.setHideUserNotFoundExceptions(true)` makes an unknown user and
  a wrong password indistinguishable.
- `POST /api/auth/forgot-password` always returns `202`.
- Registering an already-registered address returns success and sends a "you already have an
  account" email rather than creating a duplicate or reporting a conflict.

### Tokens (email verification, password reset)

- Generated from `SecureRandom`, 32 bytes, base64url encoded.
- **Only a SHA-256 hash is stored** (`email_verification_token.token_hash`,
  `password_reset_token.token_hash`), so a database disclosure does not yield usable tokens.
- **Single use** — `used_at` is stamped on redemption and a used token is rejected.
- **Expiring** — `EMAIL_VERIFICATION_TTL` (default 48h), `PASSWORD_RESET_TTL` (default 2h).
- Tokens are never written to the application log.

### Account status

`ACTIVE`, `SUSPENDED`, `DISABLED`. Enforced in two places, because either alone leaves a gap:

- **At sign-in.** A suspended or disabled account fails authentication via
  `AppUserPrincipal.isEnabled()` / `isAccountNonLocked()`, so it cannot start a new session.
- **On every subsequent request.** `AccountStatusFilter` re-reads the account's status and
  ends the session if it is no longer `ACTIVE`. The principal is built once, at sign-in, and
  then lives in the session — so without this filter a suspension would stop someone signing
  in again while leaving any session they already held fully usable, which is exactly the
  case a moderator is trying to stop. Checking here also covers a status changed directly in
  the database.

`/api/auth/me`, `/api/auth/csrf` and `/api/auth/logout` are exempt, so a suspended caller can
still be told why and sign out. Everything else under `/api` is refused with
`403 account_suspended`.

---

## CSRF

Cookie-based sessions require CSRF protection on every state-changing request.

- Token repository: `CookieCsrfTokenRepository.withHttpOnlyFalse()` writing `XSRF-TOKEN`.
- Request handler: `SpaCsrfTokenRequestHandler` (`com.giveday.security`) — the documented
  single-page-application pattern. A token supplied in the `X-XSRF-TOKEN` **header** is
  resolved in its raw form; a token supplied as a **form parameter** is resolved in the
  BREACH-protected XOR-masked form.
- The frontend client (`frontend/src/api/client.ts`) reads the cookie and sets the header on
  every `POST`, `PUT`, `PATCH` and `DELETE`, priming it with `GET /api/auth/csrf` when absent.
- **Only two mutating endpoints are exempt**: `POST /api/auth/login` and
  `POST /api/auth/register`. A caller cannot hold a token before they have a session, so
  these are protected by **rate limiting** instead.

---

## Authorisation

Authorisation is enforced on the **backend**. Frontend route guards exist purely so the UI
does not offer actions that would fail; they are never the control.

Three layers:

1. **URL rules** — `SecurityConfig.authorizeHttpRequests`. `/api/admin/**` requires
   `ROLE_PLATFORM_ADMIN`; a small explicit allowlist of `GET` routes is anonymous; every
   other `/api/**` route requires authentication.
2. **Method security** — `@EnableMethodSecurity` with `@PreAuthorize` on admin controllers as
   defence in depth.
3. **Object-level checks in the service layer** — the part that actually prevents IDOR.

### Object-level authorisation (IDOR)

Every endpoint that names a resource id verifies the caller's relationship to that resource
before acting. The central helper is `com.giveday.service.OrganisationAccess`:

| Method | Rule |
|---|---|
| `requireMember(userId, orgId)` | Caller has an `ACTIVE` membership, or is a platform admin |
| `requireAdmin(userId, orgId)` | Membership is `ACTIVE` **and** `org_role = ADMIN`, or platform admin |
| `requireVerified(orgId)` | Organisation status is `VERIFIED` |

Applied consistently:

- **Bookings** — readable and actionable only by the organiser, a member of the owning
  organisation, or a platform admin. The `.ics` and VTO PDF downloads enforce the same check.
- **Conversations and messages** — readable and postable only by a participant. An unrelated
  authenticated user receives `403`.
- **Availability posts** — a post that is not `APPROVED` is visible only to its owner.
  Discovery is restricted to members of **verified** organisations.
- **Opportunities and slots** — only members of the owning organisation may edit; non-approved
  opportunities are not publicly readable.
- **Media** — non-approved media is served only to its uploader, the owning organisation's
  members, or a platform admin.
- **Saved searches, favourites, profiles, notifications** — owner only.

These rules are covered by integration tests that assert a `403`/`404` for an unrelated
authenticated caller, not merely a `200` for the legitimate one.

### Roles

`VOLUNTEER`, `ORGANISATION`, `PLATFORM_ADMIN`, stored in `user_platform_role` and exposed as
Spring authorities with the `ROLE_` prefix. A user may hold several.

---

## Input validation

- Bean Validation annotations on **every** writable request DTO, with
  `MethodArgumentNotValidException` translated into field-level errors.
- Business rules that validation annotations cannot express are enforced in the **service
  layer**, not the controller: slot end after start, positive capacity and party size,
  min ≤ max group size, party size within the opportunity's range, past slots unbookable,
  notice period respected, suspended organisations unable to publish, unverified
  organisations unable to publish publicly or browse volunteers, only completed bookings
  reviewable, one review per booking direction.
- The **database** independently enforces the invariants that must never be violated:
  `CHECK` constraints on every status column and on time/size/coordinate ranges, foreign
  keys, and unique constraints (including the one that makes duplicate reviews and duplicate
  reminder sends impossible).

Frontend validation duplicates some of these for responsiveness and is **never trusted**.

---

## Injection

- **SQL** — all data access goes through Spring Data JPA, the Criteria API, or parameterised
  native queries with named parameters. No user value is ever concatenated into a statement.
  Full-text search uses `plainto_tsquery('english', :q)`, which treats arbitrary user input
  as a literal phrase.
- **Path traversal** — `LocalMediaStorage` generates every storage key from `SecureRandom`
  and validates keys against `^[0-9a-f]{2}/[0-9a-f]{2}/[0-9a-f]{32}\.[a-z0-9]{2,5}$` on
  read, then re-checks that the resolved path stays inside the configured root. User input
  never forms a filesystem path.
- **Template injection** — emails render through Thymeleaf using `th:text` exclusively, so
  interpolated values are escaped.

---

## Cross-site scripting

- All user-generated text — descriptions, messages, reviews, introductions — is handled as
  **plain text**. The API neither accepts nor stores sanitised HTML, and no endpoint renders
  user content as markup.
- React escapes text by default; `dangerouslySetInnerHTML` is not used anywhere in the
  frontend.
- Message bodies are length-limited and control characters are rejected.
- Response headers set by `SecurityConfig`: `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, HSTS
  (`max-age=31536000; includeSubDomains`, emitted on HTTPS requests only), and a
  `Content-Security-Policy`.
- The CSP is defence in depth on top of the escaping above. Its default is
  `GiveDayProperties.Security.DEFAULT_CSP`: `script-src 'self'` with no inline allowance,
  `object-src 'none'`, `frame-ancestors 'none'`, and `img-src` widened only to the
  OpenStreetMap tile servers the map needs. `style-src` does allow `'unsafe-inline'`,
  because Leaflet and React both set styles on elements; scripts are given no such
  latitude, which is the part that matters. Override with
  `GIVEDAY_SECURITY_CONTENTSECURITYPOLICY`, or set it blank to send no policy.

A stored-XSS integration test asserts that a `<script>` payload submitted as a message is
stored and returned verbatim as text, never interpreted.

---

## CORS

Production is **same-origin** and registers no CORS configuration at all.

`FRONTEND_DEV_ORIGIN` may list explicit development origins (comma separated) for running
Vite on its own port. There is **no wildcard origin**, and `allowCredentials` is only ever
combined with an explicit origin list. When the variable is unset, the CORS source is empty.

---

## Rate limiting

`com.giveday.security.RateLimiter` — an in-process fixed-window limiter. The deployment is a
single application container, so a shared store would be unnecessary infrastructure.

| Bucket | Default | Variable |
|---|---|---|
| Login | 10/minute | `RATE_LIMIT_LOGIN` |
| Registration | 5/hour | `RATE_LIMIT_REGISTRATION` |
| Password reset | 5/hour | `RATE_LIMIT_PASSWORD_RESET` |
| Messaging | 20/minute | `RATE_LIMIT_MESSAGES` |
| Reporting | 10/hour | `RATE_LIMIT_REPORTS` |

Exceeding a limit returns `429` as a problem response. Expired buckets are swept lazily, so
memory stays bounded without a background thread. Limiting can be disabled in tests via
`RATE_LIMIT_ENABLED=false`.

---

## File uploads

Handled by `com.giveday.storage.ImageProcessor` and `LocalMediaStorage`.

- **Content sniffing, not extensions.** The format is determined from the leading magic
  bytes (JPEG `FF D8 FF`, PNG signature, `RIFF....WEBP`). The filename and the browser's
  declared `Content-Type` are ignored for every security decision.
- **Full decode and re-encode.** Every accepted image is decoded and written out again. This
  strips EXIF and any other embedded metadata — including GPS coordinates — and guarantees
  the stored bytes really are an image rather than a payload wearing an image extension.
- **Size limits** — `MAX_UPLOAD_SIZE` at the multipart layer and `MAX_UPLOAD_BYTES` in the
  processor.
- **Dimension limits** — oversized images are scaled to `MAX_IMAGE_DIMENSION`; a thumbnail is
  generated alongside.
- **Generated filenames** — random 16-byte hex keys, sharded into two directory levels.
- **Per-entity limits** — `MAX_IMAGES_PER_ENTITY`.
- **Moderation** — uploads enter `PENDING_APPROVAL` and are not served publicly until an
  administrator approves them.
- `ImageIO.setUseCache(false)` prevents decoder temporary-file behaviour, and decoding runs
  without any network access.

---

## Error handling

`com.giveday.support.GlobalExceptionHandler` converts everything into RFC 9457
`application/problem+json`:

```json
{
  "type": "https://giveday.local/errors/validation_failed",
  "title": "Bad Request",
  "status": 400,
  "detail": "The submitted values are not valid",
  "code": "validation_failed",
  "instance": "/api/opportunities",
  "timestamp": "2026-09-17T09:00:00Z",
  "errors": [ { "field": "title", "message": "must not be blank" } ]
}
```

- Only deliberate, already-safe messages reach a client.
- Any unhandled exception is logged server side in full and reported as a generic
  `internal_error`. Stack traces, SQL, secrets and filesystem paths never leave the server.
- `server.error.include-stacktrace: never` and `include-message: never` are set.

---

## Audit

Every privileged moderation decision writes a `moderation_action` row **inside the same
transaction as the state change**, recording the administrator, entity type and id, the
action, the previous and new state, the reason and the timestamp. The audit trail therefore
cannot drift from what actually happened. It is queryable from the admin area.

Reasons are **required** for `REJECT`, `REQUEST_CHANGES` and `SUSPEND`.

---

## Privacy

- **Coarse volunteer location only.** A volunteer profile and an availability post store a
  town, a postcode area and approximate coordinates. A residential address is never
  collected and never published.
- **Contact details are not exposed by default.** Organisations reach volunteers through
  internal messaging, and `VolunteerSummaryDto` carries a display name and nothing else,
  everywhere it appears — including every discovery response.

  There is exactly one deliberate exception, and the whole rule lives in one place
  (`VolunteerContactService`) so it can be read and tested rather than hunted for. An
  organisation may see a volunteer's **email** only when all three of these hold:

  1. the caller is a member of that organisation;
  2. that organisation has an invitation the volunteer **accepted** — ignoring or declining
     an approach is not consent;
  3. the volunteer turned on `share_contact_with_verified` themselves.

  Consent does not transfer: accepting one organisation's invitation reveals nothing to any
  other. A postal address is never returned by this or anything else.
  `VolunteerContactVisibilityTest` covers every branch, including the cross-organisation one.
- **Organisation public contact details** appear only when the organisation has explicitly
  enabled `show_public_email` / `show_public_telephone`.
- **Private reputation.** Organisation-to-volunteer reviews are visible only to members of
  verified organisations, and only where the volunteer has opted into reputation. They are
  never returned by a public endpoint.
- **Account deletion anonymises.** Personal fields are cleared, the email is replaced with a
  unique non-routable placeholder, the status becomes `DISABLED` and `anonymised_at` is set.
  Bookings and audit rows remain coherent for the organisations that relied on them.
  Anonymised accounts are never emailed.
- **Data export.** `GET /api/profile/export` returns the caller's own data as JSON.
- Users control discoverability and every email notification category from their account.

---

## Logging

Structured console logging with a timestamped pattern. Deliberately **never** logged:
passwords, password hashes, verification or reset tokens, session cookies, or private
message bodies. Email addresses are redacted in mail logs (`j***@example.com`).

---

## Secrets

- No secret is committed to the repository. `.env` is git-ignored; `.env.example` contains
  development defaults only and is annotated with what must change for production.
- All production secrets arrive as environment variables.
- The bootstrap administrator password is read from the environment, used once, and never
  logged; the account is never recreated or overwritten on subsequent startups.

---

## Demo data safety

- Disabled by default.
- Refuses to run under a production profile unless `ALLOW_DUMMY_DATA_IN_PRODUCTION=true` is
  *also* set — `DemoDataGuard` throws and startup fails rather than silently seeding or
  silently skipping.
- Logs an unmissable warning banner when active.
- Demo credentials are documented as local-only and exist solely when demo mode is used.

---

## Dependency vulnerabilities

**JavaScript — scanned on every CI run.** `npm audit --audit-level=high` runs against both
`frontend/` and `e2e/` and fails the build on a high or critical advisory. Both packages
currently pass.

Advisories found and acted on during the final hardening pass:

| Package | Severity | Issue | Action |
|---|---|---|---|
| `react-router-dom` | **high** | XSS via open redirect — a path beginning `//` is reinterpreted as a protocol-relative URL | Upgraded 6.26.2 → 6.30.6. **This is the only one that shipped to users**, so it mattered most |
| `vitest` | **critical** | RCE when the Vitest API server is listening; arbitrary file read via the UI server | Upgraded 2.1.1 → 3.x |
| `vite` / `esbuild` | **high** | Dev-server path traversal, `server.fs.deny` bypass, NTLM hash disclosure via `launch-editor` on Windows | Upgraded 5.4.6 → 7.x |
| `postcss` | high | XSS via unescaped `</style>`; arbitrary `.map` file read via `sourceMappingURL` | Upgraded 8.4.47 → 8.5.x |
| `@playwright/test` | high | Browsers downloaded without verifying the SSL certificate | Upgraded 1.47.2 → 1.63 |

**Residual, accepted:** five moderate advisories remain in `frontend/`, each of which needs a
major-version jump (`vitest` 5, `vite` 8, `react-router` 7) to clear. They are not taken,
and the reason is recorded rather than hidden: every one is **development tooling or a
moderate-severity path in a library whose production use is unaffected**, and the production
artefact is a set of static files served by Spring Boot — the Vite dev server never runs in
production. Taking three major upgrades unverified at the end of a build would trade a
known, bounded risk for an unknown one. They are the first thing to pick up in the next
maintenance pass, with the test suites as the safety net.

**Java — opt-in, not on every run.** OWASP dependency-check is wired as a Maven profile:

```bash
cd backend && mvn -Psecurity-scan verify -Dnvd.api.key=<your key>
```

It fails the build on CVSS 7.0 or above. It is deliberately **not** part of the default
build or of CI, because it downloads and caches the National Vulnerability Database, which
is large and heavily rate limited without an NVD API key — wiring it into every run would
make the build depend on an external service and fail for reasons unrelated to the code.

> **Not yet executed.** This scan has been configured but has not been run here, because it
> needs an NVD API key this environment does not have. The backend's dependencies have
> therefore **not** been checked against the CVE database, and Spring Boot 3.3.5 is pinned
> — a patch release worth reviewing. Run the command above with a key before any real
> deployment. Saying the scan is configured is not the same as saying the dependencies are
> clean, and this document does not claim the latter.

---

## Production checklist

1. `SPRING_PROFILES_ACTIVE=prod`
2. `COOKIE_SECURE=true`, with TLS terminated in front of the application
3. Strong, unique `DB_PASSWORD`
4. `APP_URL` set to the real public URL
5. Real SMTP configured
6. `CREATE_WITH_DUMMY_DATA` and `ALLOW_DUMMY_DATA_IN_PRODUCTION` left unset
7. Bootstrap one administrator, then remove the bootstrap variables
8. `OPENAPI_ENABLED=false` (already the default under `prod`)
9. Back up the `giveday-postgres-data` and `giveday-uploads` volumes
10. Keep `spring.jpa.hibernate.ddl-auto=validate` — never `update` or `create`
