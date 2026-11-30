# GiveDay REST API

The API is generated from the real controllers and DTOs. The authoritative, always-current
reference is the OpenAPI document served by the application itself:

- **Swagger UI** — `http://localhost:8080/swagger-ui.html`
- **OpenAPI JSON** — `http://localhost:8080/v3/api-docs`

Both are enabled by default and disabled under the `prod` profile (`OPENAPI_ENABLED`).

This document explains the conventions that apply across all 175 operations, so the
generated reference is readable without guesswork.

---

## Authentication

GiveDay uses a **same-origin session cookie**. There is no bearer token, and nothing
authentication-related is stored in the browser beyond the cookies below.

| Cookie | Set by | Read by JavaScript | Purpose |
|---|---|---|---|
| `GIVEDAY_SESSION` | server | No (`HttpOnly`) | The session |
| `XSRF-TOKEN` | server | Yes | CSRF token to echo back |

### Signing in

```http
POST /api/auth/login
Content-Type: application/json

{ "email": "volunteer@giveday.local", "password": "DemoVolunteer123!" }
```

Responds `200` with the current-user document and sets `GIVEDAY_SESSION`. The session id is
rotated on sign-in, so a session fixed before authentication is discarded.

Signing out is `POST /api/auth/logout` (`204`); the Node session store invalidates the
current session.

### CSRF

Every **mutating** request (`POST`, `PUT`, `PATCH`, `DELETE`) must echo the `XSRF-TOKEN`
cookie value in the `X-XSRF-TOKEN` header. Call `GET /api/auth/csrf` once to obtain it
(`204`, sets the cookie).

```http
POST /api/bookings
Content-Type: application/json
X-XSRF-TOKEN: <value of the XSRF-TOKEN cookie>
```

Omitting it returns `403`.

`POST /api/auth/login` and `POST /api/auth/register` are the only exemptions — a caller
cannot hold a token before they have a session. Both are rate limited instead.

### The current user

```http
GET /api/auth/me
```
```json
{
  "id": "…", "email": "…", "displayName": "…", "telephone": "…",
  "roles": ["VOLUNTEER", "ORGANISATION"],
  "emailVerified": true,
  "status": "ACTIVE",
  "organisations": [
    { "id": "…", "name": "Riverbank Conservation Trust",
      "role": "ADMIN", "status": "ACTIVE", "verified": true }
  ]
}
```

Returns `401` when anonymous.

---

## Authorisation

Roles are `VOLUNTEER`, `ORGANISATION` and `PLATFORM_ADMIN`; a user may hold several.

Authorisation is enforced **server side on every endpoint**. Beyond the role check, each
endpoint that names a resource verifies the caller's relationship to that specific
resource — there are no endpoints where knowing an id is sufficient.

| Situation | Response |
|---|---|
| Anonymous caller on an authenticated endpoint | `401` `unauthenticated` |
| Authenticated but not permitted | `403` `forbidden` |
| Resource exists but the caller should not know that | `404` `not_found` |

The last row is deliberate: an unapproved opportunity, a draft organisation and a
non-approved availability post are all reported as *not found* to an outsider rather than
as *forbidden*, which would confirm they exist.

---

## Errors

All errors are RFC 9457 problem documents (`application/problem+json`).

```json
{
  "type": "https://giveday.local/errors/validation_failed",
  "title": "Bad Request",
  "status": 400,
  "detail": "The submitted values are not valid",
  "code": "validation_failed",
  "instance": "/api/opportunities",
  "timestamp": "2026-09-18T09:00:00Z",
  "errors": [
    { "field": "title", "message": "must not be blank" },
    { "field": "maxGroupSize", "message": "must be greater than or equal to 1" }
  ]
}
```

`code` is the stable, machine-readable identifier — match on it, not on `detail`. The
`errors` array is present for validation failures and maps directly onto form fields.

### Codes worth handling explicitly

| Code | Status | Meaning |
|---|---|---|
| `validation_failed` | 400 | Field-level validation; see `errors` |
| `invalid_credentials` | 401 | Sign-in failed (identical for unknown account, wrong password and suspended account) |
| `unauthenticated` | 401 | No session |
| `forbidden` | 403 | Authenticated but not permitted |
| `not_found` | 404 | No such resource, or none the caller may see |
| `booking.slot_full` | 409 | The date filled up before acceptance |
| `booking.duplicate` | 409 | The caller already holds a booking on that date |
| `booking.party_size` | 422 | Party size outside the opportunity's range |
| `booking.notice_period` | 422 | The date is sooner than the organisation's minimum notice |
| `organisation.not_verified` | 409 | Only verified organisations may publish |
| `organisation.incomplete` | 422 | Not enough detail to submit for verification |
| `member.last_admin` | 409 | Would leave the organisation with no administrator |
| `opportunity.no_slots` | 422 | Cannot submit an opportunity with no future dates |
| `invitation.not_pending` | 409 | Already answered |
| `token.expired` / `token.used` / `token.invalid` | 400 | Verification or reset link no longer usable |
| `concurrent_modification` | 409 | Someone else changed it first; reload and retry |
| `rate_limited` | 429 | Too many attempts |
| `media.unsupported_format` | 400 | Not a JPEG, PNG or WebP |
| `account_suspended` | 403 | The account was suspended; the session has been ended |
| `method_not_allowed` | 405 | Wrong HTTP verb for this path; the `Allow` header lists the right ones |
| `unsupported_media_type` | 415 | The body was sent in a content type this endpoint cannot read |
| `opportunity.not_pending_review` | 409 | Only a submitted opportunity can be approved, rejected or sent back |
| `organisation.not_pending_verification` | 409 | Only an organisation that submitted for verification can be decided on |
| `availability_post.not_pending_approval` | 409 | Only a submitted availability post can be decided on |
| `search.latitude` / `search.longitude` / `search.radius` | 400 | Coordinate or radius outside the permitted range |
| `internal_error` | 500 | Unexpected; details are logged server side only |

Stack traces, SQL and filesystem paths never appear in a response.

---

## Pagination

Every collection that can grow returns the same envelope:

```json
{ "items": [], "page": 0, "pageSize": 20, "totalItems": 143, "totalPages": 8 }
```

Controlled by `?page=` (zero-based) and `?pageSize=`. `pageSize` is clamped to
`giveday.search.max-page-size` (100 by default); asking for more is not an error, it is
simply capped. `page` is likewise floored at 0, and the `page` in the response is the page
actually served — so it is safe to render "page N of M" straight from the envelope.

---

## Endpoint groups

| Prefix | Purpose | Access |
|---|---|---|
| `/api/auth/**` | Registration, sign-in, verification, password recovery | Public |
| `/api/reference/**` | Activity types, causes, physical levels, report reasons | Public |
| `/api/opportunities/search`, `/map`, `/featured` | Discovery | Public |
| `/api/opportunities/{id}`, `/slots`, `/reviews` | Opportunity detail | Public (approved only) |
| `/api/organisations`, `/{id}/public`, `/slug/{slug}`, `/{id}/reviews` | Organisation profiles | Public (verified only) |
| `/api/media/{id}/file`, `/thumbnail` | Image delivery | Public (approved only) |
| `/api/profile/**` | The caller's own profile, preferences, export, deletion | Authenticated |
| `/api/bookings/**`, `/api/my/history` | Booking workflow, calendar, VTO confirmation | Authenticated |
| `/api/availability-posts/**` | Publishing and discovering volunteer availability | Authenticated |
| `/api/invitations/**` | Organisation invitations | Authenticated |
| `/api/conversations/**`, `/api/notifications/**`, `/api/blocks` | Messaging and notifications | Authenticated |
| `/api/reviews/**`, `/api/reports`, `/api/favourites/**`, `/api/saved-searches/**` | Marketplace quality | Authenticated |
| `/api/organisations/{id}/**` | Organisation management | Organisation members |
| `/api/admin/**` | Moderation queues, user and organisation management, audit | `PLATFORM_ADMIN` |

---

## Opportunity search

`GET /api/opportunities/search` is the most involved endpoint. It returns only
`APPROVED` opportunities belonging to `VERIFIED` organisations, and filters against **real
bookable slots**, never an opportunity-level date range.

| Parameter | Notes |
|---|---|
| `q` | Free text over title, summary, description, organisation name and activity/cause labels |
| `location` | Town or postcode, resolved by the bundled UK gazetteer |
| `lat`, `lng`, `radiusKm` | Explicit coordinates take precedence over `location`. Validated: latitude −90..90, longitude −180..180, radius 1..1000 km. Out of range is `400`, not an empty result |
| `bbox` | `minLng,minLat,maxLng,maxLat` — the "search this area" interaction; takes precedence over radius |
| `remote` | `true` = remote only, `false` = exclude remote, omitted = both |
| `date`, `dateFrom`, `dateTo`, `beforeDate` | `date` is shorthand for a single day |
| `timeOfDay` | `MORNING` (before 12:00), `AFTERNOON` (12:00–17:00), `EVENING` (from 17:00), `FULL_DAY` (6 hours or more); repeatable, OR-ed |
| `groupSize` | The opportunity must accept a party of this size |
| `activityTypeIds`, `causeTypeIds` | Repeatable; OR within, AND against other filters |
| `cost` | `FREE`, `OPTIONAL_DONATION`, `PAID`; repeatable |
| `minDurationMinutes`, `maxDurationMinutes` | Derived from slot start/end |
| `environment` | `INDOOR`, `OUTDOOR`, `MIXED`, `REMOTE`; repeatable |
| `physicalLevel` | `LIGHT`, `MODERATE`, `DEMANDING`; repeatable |
| `corporateFriendly`, `wheelchairAccessible`, `dbsRequired`, `trainingRequired`, `parking`, `publicTransport` | Booleans |
| `maxMinimumAge` | `16` returns opportunities whose minimum age is 16 or lower |
| `skills` | Repeatable, matched case-insensitively |
| `hasSpaces` | The slot must have room (for `groupSize` when supplied) |
| `noticeCompatible` | The date must respect the organisation's minimum notice |
| `sort` | `SOONEST` (default), `DISTANCE`, `NEWEST`, `RATING` |

The response wraps the usual page envelope and adds where the search was centred:

```json
{
  "results": { "items": [], "page": 0, "pageSize": 20, "totalItems": 41, "totalPages": 3 },
  "resolvedLocation": { "name": "Manchester", "latitude": 53.4808, "longitude": -2.2426, "radiusKm": 25 },
  "locationUnresolved": false
}
```

When a typed location cannot be resolved, `locationUnresolved` is `true` and the search
runs **without** a distance filter rather than returning nothing.

Each result card carries everything needed to render it — organisation, verified badge,
activity tags, distance, next slot with remaining capacity, group-size range, cost,
physical level, rating and whether the caller has favourited it — so a results grid never
needs a second request per result.

---

## State-changing commands

State transitions are explicit `POST` commands rather than a `PATCH` of a status field, so
each one can enforce its own rules:

```
POST /api/opportunities/{id}/submit
POST /api/opportunities/{id}/confirm-availability
POST /api/bookings/{id}/accept
POST /api/bookings/{id}/decline
POST /api/bookings/{id}/cancel
POST /api/invitations/{id}/accept
POST /api/admin/opportunities/{id}/approve
POST /api/admin/organisations/{id}/request-changes
```

`GET` is never used to change state.

Administrator decisions accept a `reason`, **required** for `reject`, `request-changes` and
`suspend`, and every decision writes a `moderation_action` audit row in the same
transaction as the state change.

---

## File downloads

| Endpoint | Content type |
|---|---|
| `GET /api/bookings/{id}/calendar.ics` | `text/calendar` — accepted or completed bookings |
| `GET /api/bookings/{id}/confirmation.pdf` | `application/pdf` — completed bookings, for employer VTO evidence |
| `GET /api/profile/export` | `application/json` — the caller's own data |
| `GET /api/media/{id}/file`, `/thumbnail` | `image/jpeg` or `image/png` |

All of these check the caller's relationship to the resource first.

---

## Uploads

`POST /api/media` takes `multipart/form-data` with a `file` part. The format is determined
by inspecting the file's leading bytes, not its name or declared content type; the image is
re-encoded (which strips EXIF), a thumbnail is generated, and the asset enters
`PENDING_APPROVAL`. It is not served publicly until an administrator approves it.

---

## Rate limits

`429 rate_limited` applies to sign-in (10/minute), registration (5/hour), password reset
(5/hour), messaging (20/minute) and reporting (10/hour). All are configurable.

Sign-in and password reset are limited per email address *and* per caller; registration per
caller. The caller is the socket address, **not** `X-Forwarded-For` — that header is only
believed when the immediate peer is listed in `giveday.security.trusted-proxies`, which is
empty by default. Any client can forge it, and honouring it unconditionally would hand every
caller an unlimited supply of fresh buckets. Set that property when you put a reverse proxy
in front of the application, and to nothing otherwise.

---

## Polling

There are no WebSockets by design. The two endpoints intended for polling are
`GET /api/conversations/unread-count` and `GET /api/notifications/unread-count`; each is a
single counting query. Roughly 15–30 second intervals are appropriate.
