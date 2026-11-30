# GiveDay — exploratory QA findings

> Historical audit report from the former Java backend. Its source paths and test totals
> describe the application as examined in September 2026; current Node backend verification
> is tracked in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

**Tested:** 19 September 2026
**Target:** `http://localhost:8081` — `volunteeringapp-app-1` + `volunteeringapp-postgres-1`, seeded with demo data (102 users, 87 opportunities, 30 organisations)
**Method:** feature inventory from `routes.tsx` and the 26 REST controllers, then API probing with curl (all three demo roles plus ten additional seeded accounts and two freshly registered accounts), and browser testing with Playwright/Chromium against the real UI.

Every finding below was reproduced against the running application. Repro commands are included verbatim. Line references are to the code as tested.

---

> ## Status: all 14 findings fixed and re-verified
>
> Every finding in this report has been fixed, and each fix re-verified against a rebuilt
> container — not just against the test suite. The **Verification** block under each finding
> records what the application actually did afterwards.
>
> Finding 14 (sole administrator strands an organisation by closing their account) was found
> *during* the fix pass and is included here with the rest.
>
> **Suites after the fixes**
>
> | Suite | Before | After |
> |---|---|---|
> | Backend (`mvn test`) | 206 green | **230 green**, 24 added |
> | Frontend (`vitest`) | 66 green | **68 green**, 2 added |
> | `tsc --noEmit`, `eslint`, `vite build` | clean | clean (0 errors, same 10 advisory warnings) |
> | Playwright, committed suite | 46 green | **46 green**, 1 skipped |
> | Playwright, exploratory sweeps | — | **10 green**, route sweep clean for all three roles |
>
> Every fix was also re-verified against a rebuilt container, and finally against a database
> rebuilt from empty (`docker compose down -v`) — which is what proved the two seeder fixes.
>
> One fix was wrong on the first attempt and the new test caught it — see the note under
> finding 4, which is the most useful thing in this document.

---

## Summary

| # | Severity | Finding | Area | Status |
|---|----------|---------|------|--------|
| 1 | **High** | `/api/profile` returns 404 for any user without a `volunteer_profile` row — the Profile page shows "Something went wrong" | Backend | Fixed |
| 2 | **High** | No UI anywhere to create an organisation; the "Register your organisation" journey is a closed loop | Frontend | Fixed |
| 3 | **High** | Suspending an account does not end its existing sessions — a suspended user keeps full write access | Backend / security | Fixed |
| 4 | **High** | `X-Forwarded-For` is trusted unconditionally, so every IP-based rate limit is bypassable | Backend / security | Fixed |
| 5 | Medium | `bookable` ignores `minNoticeDays`; the UI offers dates the server always rejects with 422 | Backend + Frontend | Fixed |
| 6 | Medium | An admin can approve and publish a DRAFT that was never submitted for moderation | Backend / moderation | Fixed |
| 7 | Medium | Wrong HTTP method returns 500 instead of 405; wrong `Content-Type` returns 500 instead of 415 | Backend | Fixed |
| 8 | Low | Pagination echoes the un-clamped `page` value | Backend | Fixed |
| 9 | Low | `POST /api/reviews` checks booking state before ownership, leaking whether an arbitrary booking is completed | Backend | Fixed |
| 10 | Low | Invalid geo parameters (`radiusKm=-10`, `lat=999`) are silently accepted | Backend | Fixed |
| 11 | Low | Re-joining a waitlist with a different party size returns 201 but silently changes nothing | Backend | Fixed |
| 12 | Low | No `Content-Security-Policy` header | Backend / hardening | Fixed |
| 13 | Low | `flow8-leave-a-review` depends on a single exhaustible seed record and breaks permanently once it is consumed | Test suite | Fixed |
| 14 | **High** | The sole administrator of an organisation can strand it by closing their account, bypassing the last-admin rule | Backend | Fixed |

Findings 1 and 5 are the two the reporter noticed. Finding 2 is the most likely explanation for "I can't see my own opportunities" — see the note under it.

---

## 1. `/api/profile` returns 404 for any user without a volunteer profile row — High

**What happens.** `GET /api/profile` is a hard 404 for the organisation and platform-admin demo accounts. In the browser, `/profile` renders the "Something went wrong" error state, and `/dashboard` fires a failed request on every load. The volunteer account is fine. This is deterministic per account, not intermittent — it only *looks* intermittent because it depends on which account you are signed in as.

```
# ten calls each, same session
vol: 200 200 200 200 200 200 200 200 200 200
org: 404 404 404 404 404 404 404 404 404 404
adm: 404 404 404 404 404 404 404 404 404 404
```

Browser sweep of every authenticated route:

```
===== VOLUNTEER =====
  clean
===== ORGANISATION =====
  [http] /dashboard :: 404 GET /api/profile
  [error-state] /profile :: Something went wrong
  [http] /profile :: 404 GET /api/profile
===== ADMIN =====
  [http] /dashboard :: 404 GET /api/profile   (fires twice)
  [error-state] /profile :: Something went wrong
  [http] /profile :: 404 GET /api/profile
```

**Why.** `VolunteerProfileService.requireProfile` (`backend/src/main/java/com/giveday/service/VolunteerProfileService.java:174`) throws `notFound("Profile")` when no `volunteer_profile` row exists. Several code paths create a user with the `VOLUNTEER` platform role but no profile row:

- `DemoDataGenerator.newUser` (`backend/src/main/java/com/giveday/seed/DemoDataGenerator.java:1470`) adds `PlatformRole.VOLUNTEER` and a notification-preference row, but no `VolunteerProfile`. Only `createVolunteers` calls `createProfile` afterwards, so all organisation users miss out.
- The seeded platform admin (`DemoDataGenerator.java:393-407`) creates preferences but no profile.
- **`BootstrapAdminService` (`backend/src/main/java/com/giveday/service/BootstrapAdminService.java:84-96`) does the same** — it creates the admin `AppUser` and a `UserNotificationPreference`, and never creates a `VolunteerProfile`. This is a production path, not just a demo-data problem: the bootstrap admin of a real deployment will always 404 on their own profile page.

Only `AuthService.register` (`AuthService.java:107-109`) creates the profile, which is why freshly registered users are unaffected.

```sql
select count(*) filter (where p.user_id is null), count(*)
from app_user u left join volunteer_profile p on p.user_id = u.id;
-- 53 | 102     every organisation user, plus the admin
```

**Fix.** Two changes, both worth making:

- Make `requireProfile` create-on-read (lazily insert an empty `VolunteerProfile` for any user that lacks one) so the endpoint cannot 404 for a valid session. `PUT /api/profile` has the same problem and currently offers no way to self-heal.
- Create the `VolunteerProfile` alongside the `UserNotificationPreference` in `BootstrapAdminService` and `DemoDataGenerator.newUser`, so the two stay in step.

Also worth fixing: the Profile page renders a bare "Something went wrong" for a 404. A missing profile should render the empty form, not an error state.

**Fixed.** `requireProfile` and `requirePreferences` now create the missing row on first read, so a valid session can never be answered with a 404 the caller can do nothing about. `get()` and `getPreferences()` dropped `readOnly = true` accordingly. The three creation paths that skipped the row — `BootstrapAdminService`, `DemoDataGenerator.newUser` and the seeded admin — now create it alongside the notification preferences, so the two stay in step. `createProfile` fills in the row rather than inserting a second one. On the frontend, a 404 from the profile endpoint now renders the empty form instead of the generic error state.

**Verification** — on the rebuilt container:

```
vol  200 200 200 200 200
org  200 200 200 200 200      (was 404 every time)
adm  200 200 200 200 200      (was 404 every time)
notification-preferences: vol=200 org=200 adm=200
```

The browser route sweep now reports `clean` for all three roles, where organisation and admin previously hit "Something went wrong" on `/profile`. Covered by `ProfileAndProtocolIntegrationTest`, which deletes a profile row and asserts the read recreates it.

---

## 2. There is no way to create an organisation through the website — High

**What happens.** The marketing site invites organisations to sign up, and the journey dead-ends:

1. `frontend/src/pages/public/Home.tsx:272` — a "Register your organisation" button → `/register`
2. `frontend/src/components/layout/AppShell.tsx:171` — a footer "Register an organisation" link → `/register`
3. `/register` is the ordinary volunteer sign-up form. `frontend/src/pages/public/Register.tsx:123` tells the user: *"Registering an organisation? Create your volunteer account first, then set up your organisation from your dashboard."*
4. The dashboard has no such affordance. Its only organisation-related link is the same footer link back to `/register`.

Browser evidence, signed in, scanning every anchor on the dashboard:

```
dashboard mentions "organisation": true
dashboard org-ish links: 1
  link: "Register an organisation" -> /register
nav links matching organisation/setup: ["Register an organisation|/register"]
```

**Why.** `organisationsApi.create` exists in the API client (`frontend/src/api/organisations.ts:119`) but **is never called from any component.** Grepping every `organisationsApi.*` usage in `frontend/src` returns twelve call sites, and `create` is not among them. The backend endpoint works perfectly — driving it directly takes a brand-new account all the way through:

```
POST /api/auth/register                    -> 201
POST /api/organisations                    -> 201  (status DRAFT, callerRole ADMIN)
GET  /api/auth/me                          -> roles now ["ORGANISATION","VOLUNTEER"],
                                              organisations[0] present
POST /api/opportunities                    -> 201
POST /api/opportunities/{id}/slots         -> 201
POST /api/admin/organisations/{id}/approve -> 200
POST /api/opportunities/{id}/submit        -> 200
POST /api/admin/opportunities/{id}/approve -> 200
GET  /api/opportunities/search?q=...       -> the listing is now public
```

So the entire organisation side of the product is reachable only by an API client. Any user who is not already a member of a seeded organisation cannot post an opportunity, and therefore cannot see any opportunities of their own — `RequireOrganisation` (`frontend/src/components/routing/Guards.tsx:44`) renders `Forbidden` for them, because `user.organisations` is empty.

**On the reported "can't see my own opportunities":** the organisation *listing* itself is sound. For the demo organisation, `GET /api/organisations/{orgId}/opportunities` returned all 9 records and the page rendered 9 of 9 titles, with the status filter counts matching (`DRAFT 1`, `APPROVED 4`, and so on), and a newly created draft appeared immediately. The bug is upstream: without an organisation-creation screen, a user who followed the advertised journey never gets an organisation to look at.

**Fix.** Add an organisation-creation page (route, form, `organisationsApi.create` call), invalidate the `me` query afterwards so `user.organisations` refreshes, and point the two CTAs at it — for a signed-in user directly, for an anonymous one via `/register?next=...`.

**Fixed.** New page `frontend/src/pages/org/NewOrganisation.tsx` at route `/org/new`, deliberately mounted inside `RequireAuth` but *outside* `RequireOrganisation` — the guard that would otherwise render `Forbidden` on the one page you need when you have no organisation. It calls `organisationsApi.create`, then awaits `useAuth().refresh()` before navigating, so the route guards see the new membership rather than bouncing the caller off the page they just created. All four entry points now lead there: the home call to action and the footer link (to `/org/new` when signed in, `/signin?next=%2Forg%2Fnew` otherwise), the hint on the registration page, and a new card on the dashboard shown only to users who are not yet in an organisation.

**Verification.** `Home.test.tsx` covers both call-to-action paths (signed-in → `/org/new`, anonymous → the sign-in redirect). The route sweep reaches `/org/new` cleanly for all three roles.

---

## 3. Suspension does not end existing sessions — High

**What happens.** A new sign-in by a suspended account is correctly refused:

```
POST /api/auth/login  ->  401  "That email address and password do not match an active account"
```

But a session that was already open when the suspension landed keeps working, with full write access:

```
# sign in (account ACTIVE), suspend via the admin API, then re-use the same cookie jar:
GET  /api/auth/me                ->  200   (and it reports "status":"SUSPENDED")
GET  /api/bookings/mine          ->  200
PUT  /api/profile                ->  200   profile updated
POST /api/availability-posts     ->  201   new post created
```

Only the SPA reacts — `RequireAuth` (`frontend/src/components/routing/Guards.tsx:26`) sees `status === 'SUSPENDED'` and redirects to `/suspended`. That is a client-side redirect, so calling the API directly, or simply keeping the tab open, bypasses it entirely.

**Impact.** A moderator suspending an abusive account does not actually stop them until they choose to sign out. `docs/IMPLEMENTATION_STATUS.md` lists "Account suspension handling" as IMPLEMENTED / TESTED, which overstates what is enforced.

**Fix.** Invalidate the user's sessions when `AdminUserService` suspends them (Spring Security's `SessionRegistry` / `expireNow()`, given `maximumSessions(10)` is already configured), and/or add a filter that rejects requests whose principal resolves to a non-`ACTIVE` account. A filter is the more robust of the two because it also covers a suspension applied directly in the database.

**Fixed.** New `AccountStatusFilter` (`backend/src/main/java/com/giveday/security/AccountStatusFilter.java`), added to the chain after `SecurityContextHolderFilter`. It re-reads the account's status on every `/api` request and refuses with `403 account_suspended` when it is no longer `ACTIVE`. One indexed primary-key lookup per authenticated request; it also catches a status changed directly in the database, which a `SessionRegistry` approach would miss.

The session is deliberately *not* invalidated. It grants nothing — every route except `/api/auth/me`, `/api/auth/csrf` and `/api/auth/logout` is refused right there — and keeping it means the SPA can still identify the caller and show them the suspended notice, instead of bouncing them to a sign-in form that then refuses them with a message about credentials that has nothing to do with why.

**Verification** — against a rebuilt container, suspending a live session mid-flight:

```
before suspend   GET /api/bookings/mine   200
(admin suspends the account; DB status: SUSPENDED)
GET  /api/bookings/mine      403  account_suspended
GET  /api/bookings/mine      403  again - the check is per request, not a one-off
PUT  /api/profile            403  account_suspended
GET  /api/auth/me            200  status: SUSPENDED, so the SPA can explain
(admin reactivates)
GET  /api/bookings/mine      200  the same session works again, no re-login needed
```

The last line is worth noting: because the session is refused rather than destroyed,
reactivating an account restores it immediately. Invalidating would have forced the user to
sign in again after a suspension that was lifted — or was a mistake.

Covered by `AccountAndProxyTrustIntegrationTest`, which asserts the refusal on a read, on a
write, that it repeats on the next request rather than being a one-off, and that
`/api/auth/me` stays reachable.

---

## 4. `X-Forwarded-For` is trusted unconditionally, defeating every IP rate limit — High

**What happens.** `AuthController.clientIdentity` (`backend/src/main/java/com/giveday/api/AuthController.java:199-205`) reads `X-Forwarded-For` straight from the request and uses it as the rate-limit key, with no trusted-proxy check. The documented deployment (`docker-compose.yml`, README "Browser ──HTTPS──► GiveDay application container") puts the container directly in front of the browser, so that header is attacker-controlled.

Login — the same client, same second, one exhausted bucket:

```
# no header — the IP bucket is spent
POST /api/auth/login                             ->  429
# spoofed header, three different values
POST /api/auth/login  X-Forwarded-For: 10.9.9.1  ->  401   (attempt allowed)
POST /api/auth/login  X-Forwarded-For: 10.9.9.2  ->  401
POST /api/auth/login  X-Forwarded-For: 10.9.9.3  ->  401
```

Registration (`registration-per-hour: 5`, keyed on IP only, `AuthController.java:89`):

```
# 8 registrations, no header
201 201 429 429 429 429 429 429
# 8 registrations, a fresh spoofed IP each time
201 201 201 201 201 201 201 201
```

Password reset (`password-reset-per-hour: 5`, keyed on IP only, `AuthController.java:147,156`):

```
# 8 reset requests at one address with spoofed IPs
202 202 202 202 202 202 202 202
```

**Impact.** Registration spam, and unlimited password-reset email to any address (an email-bombing amplifier, sent from your domain). Login is partly protected because it *also* rate-limits per email address (`AuthController.java:100`), so a single account stays covered — but credential stuffing spread across many accounts from one host is unrestricted.

**Fix.** Only honour `X-Forwarded-For` when the immediate peer is a configured trusted proxy, and fall back to `request.getRemoteAddr()` otherwise. Spring Boot's `server.forward-headers-strategy=FRAMEWORK` plus a `ForwardedHeaderFilter` behind an allowlist is the standard shape. Add a per-email bucket to password reset as well, so the control does not rest on the network identity alone.

**Fixed — and the first attempt was wrong, which is worth reading.**

The obvious fix was to believe `X-Forwarded-For` only when the immediate peer is a configured trusted proxy (`giveday.security.trusted-proxies`, empty by default), and otherwise use `request.getRemoteAddr()`. That is what the fix did, the unit tests for it passed, and it was wrong.

`application.yml` sets `server.forward-headers-strategy: framework`, which registers Spring's `ForwardedHeaderFilter`. That filter **rewrites the request so `getRemoteAddr()` returns whatever `X-Forwarded-For` said**. So the new code was reading the forged value and then checking the forged value against the trusted list — trusting the header against itself. The bypass still worked, unchanged.

What caught it was `AccountAndProxyTrustIntegrationTest.forwardedForIsIgnoredFromAnUntrustedPeer`, which failed with `expected 429 but was 201`. Because that test also asserts its own premise (rate limiting on, limit 2, trusted list empty), the failure could not be explained away as a misconfigured test.

The real fix needs the true socket peer, captured before anything can rewrite it: `PeerAddressFilter` (`backend/src/main/java/com/giveday/security/PeerAddressFilter.java`) records `getRemoteAddr()` into a request attribute at `Ordered.HIGHEST_PRECEDENCE`, ahead of `ForwardedHeaderFilter` (which Spring Boot orders at `HIGHEST_PRECEDENCE + 30`). `clientIdentity` reads that, then decides whether to believe the header.

Password reset and resend-verification also gained a per-email bucket alongside the per-caller one, so a single inbox cannot be bombed even from genuinely different addresses.

**Verification** — on the rebuilt container, a fresh spoofed `X-Forwarded-For` on every request:

```
registration burst (limit 5/hour):   201 201 201 201 201 429 429 429
login burst (limit 10/min):          401 401 401 401 401 401 401 401 401 401 429 429 429 429
password reset (limit 5/hour):       202 202 202 202 202 429 429 429
```

Before the fix all of these were unlimited. `SecurityHardeningIntegrationTest`'s existing bucket-isolation tests were updated to vary the real socket address rather than the header, since the header is no longer trusted from an arbitrary peer — that is the behaviour under test now, not a workaround.

---

## 5. `bookable` ignores the minimum notice period — Medium

**What happens.** A volunteer is offered a date, picks it, submits, and only then is told they cannot have it.

Browser reproduction against "Digital skills drop-in in Manchester" (`minNoticeDays: 3`), with today being 19 September:

```
slot options rendered: 6
first option text: "Sun 20 Sep 2026 09:00–14:00 · 5 hrs 12 spaces left"
first option radio disabled: false
first option marked "Full": false
selected the first date
submit button found: 1 enabled=true
after submitting: "This organisation needs at least 3 days' notice"
```

Nothing on the page mentions a notice period before submission.

**Why.** Two rules disagree:

- `OpportunityMapper.toSlotResponse` (`backend/src/main/java/com/giveday/mapper/OpportunityMapper.java:166-168`) computes `bookable` from status, date-not-in-the-past, and remaining capacity. It never consults `minNoticeDays`.
- `BookingService` (`backend/src/main/java/com/giveday/service/BookingService.java:142-144`) rejects the booking when `daysAway < minNoticeDays`.

So `GET /api/opportunities/{id}/slots` reports `"date":"2026-09-20","bookable":true,"remainingCapacity":12` for a slot that `POST /api/bookings` will always 422. Search results carry the same wrong flag on `nextSlot`.

`frontend/src/components/opportunities/BookingPanel.tsx:151` drives the radio's `disabled` state from exactly that field (`const full = !slot.bookable || slot.remainingCapacity <= 0`), so the control is enabled and the user walks into the error.

**Fix.** Fold the notice period into `bookable` in the mapper (it already receives `today`, and the opportunity is reachable from the slot). Then fix the label too: `BookingPanel` renders a single "Full" caption for every unbookable reason, so a date excluded by the notice period would be labelled "Full" and offered a waiting list, which is wrong in a different way. Give the panel a reason — "Too soon", "Full", "Closed" — rather than one boolean.

**Fixed.** `OpportunityMapper.toSlotResponse` now derives `bookable` from a single `notBookableReason` helper that consults the opportunity's `minNoticeDays` alongside status, date and capacity, so it cannot disagree with `BookingService` again. The reason is exposed on the DTO as `notBookableReason` (`PAST`, `CANCELLED`, `CLOSED`, `TOO_SOON`, `FULL`, or null).

That also fixed a second bug the original report noted: `BookingPanel` rendered one "Full" caption for every unbookable reason, so a date excluded by the notice period would have been labelled "Full" *and* offered a waiting list — which would not have got anyone a place. The panel now labels the actual reason and offers the waiting list only when the slot is genuinely `FULL`. It also states the notice period above the date list, before anyone picks.

**Verification** — every slot of the first 25 opportunities on the rebuilt container:

```
slots checked: 127   bookable-inside-notice: 0
reason breakdown: {'TOO_SOON': 8, None: 118, 'FULL': 1}
```

`SlotBookabilityIntegrationTest` asserts the general property — every slot reported bookable can actually be booked — across a spread either side of the notice boundary.

---

## 6. An admin can approve a draft that was never submitted — Medium

**What happens.** The moderation endpoints do not check that the record is actually awaiting moderation.

Organisation — submission was refused as incomplete, and approval still succeeded:

```
POST /api/organisations/{id}/submit-verification  -> 422 organisation.incomplete
POST /api/admin/organisations/{id}/approve        -> 200
GET  /api/organisations/{id}
  -> "status":"VERIFIED", "verificationSubmittedAt":null, "verifiedAt":"2026-09-19T17:16:37Z"
```

An organisation is now verified having submitted no evidence at all, and the audit trail records an approval against a null submission.

Opportunity — a private draft, never submitted, published by an admin:

```
GET  /api/opportunities/{id}                 -> "moderationStatus":"DRAFT"
POST /api/admin/opportunities/{id}/approve   -> 200
GET  /api/opportunities/{id}
  -> "moderationStatus":"APPROVED", "publishedAt":"2026-09-19T17:16:52Z"
```

**Impact.** An organisation's unfinished draft can be pushed live without their action — a consent problem, not just a workflow one. And because verification can be granted without a submission, the "verified" badge stops meaning that anything was reviewed.

**Fix.** Guard the transitions in the admin services: `approve`, `reject` and `request-changes` should require `PENDING_APPROVAL` (or `PENDING_VERIFICATION` for organisations) and return 409 otherwise, the way `BookingService` already does for accept ("Only a pending request can be accepted").

**Fixed.** A `requireModeratable` guard in all three moderation services (`OpportunityService`, `AdminOrganisationService`, `AdminAvailabilityPostService`). `approve`, `reject` and `request-changes` now require the record to be awaiting review and return `409` otherwise. `suspend`, `archive` and `restore` are deliberately left unconstrained — those are corrective actions on records that are already live.

**Verification** — on the rebuilt container:

```
POST /api/admin/opportunities/{draft}/approve
  -> 409 opportunity.not_pending_review
moderationStatus after: DRAFT     (unchanged, and no audit row written)
```

`ModerationTransitionIntegrationTest` covers both the refusals and the still-working happy paths.

---

## 7. Protocol errors return 500 instead of 405 / 415 — Medium

**What happens.** Spring's `HttpRequestMethodNotSupportedException` and `HttpMediaTypeNotSupportedException` have no `@ExceptionHandler` in `GlobalExceptionHandler` (`backend/src/main/java/com/giveday/support/GlobalExceptionHandler.java`), so they fall through to the catch-all at line 128 and are logged at ERROR as "Unhandled exception".

```
GET    /api/saved-searches/{id}/run   -> 500   (should be 405; the endpoint is POST)
PUT    /api/notifications/read-all    -> 500   (should be 405)
POST   /api/reference/all             -> 500   (should be 405)
PATCH  /api/profile                   -> 500   (should be 405)
GET    /api/bookings                  -> 500   (should be 405)
POST   /api/reports  Content-Type: text/plain
                                      -> 500   (should be 415)
```

Server log for each:

```
ERROR c.g.support.GlobalExceptionHandler - Unhandled exception for GET /api/saved-searches/.../run
org.springframework.web.HttpRequestMethodNotSupportedException: Request method 'GET' is not supported
```

**Impact.** Wrong status codes for clients, and — more importantly — any crawler or misconfigured client fills the error log with fake "unhandled exception" ERROR entries, which is exactly the signal you would want to stay clean so real 500s are visible.

**Fix.** Add handlers for `HttpRequestMethodNotSupportedException` → 405 and `HttpMediaTypeNotSupportedException` → 415, logged at WARN or below, following the `problem+json` shape the other handlers already use.

**Fixed.** `GlobalExceptionHandler` gained handlers for `HttpRequestMethodNotSupportedException` → 405 (with the `Allow` header RFC 9110 requires), `HttpMediaTypeNotSupportedException` → 415, and `HttpMediaTypeNotAcceptableException` → 406. All log at debug rather than error, so a crawler probing with the wrong verb no longer fills the log with fake "unhandled exception" entries.

**Verification** — on the rebuilt container:

```
GET   /api/saved-searches/{id}/run   405     PATCH /api/profile        405
PUT   /api/notifications/read-all    405     GET   /api/bookings       405
POST  /api/reference/all             405     POST /api/reports (text/plain)  415
Allow: GET,PUT,DELETE
```

One thing worth recording: a wrong verb on a *read-only public* route (`POST /api/reference/all` while signed out) is `401`, not `405` — authentication is decided before the handler is matched. That ordering is correct, and `ProfileAndProtocolIntegrationTest` asserts both cases so nobody "fixes" it later.

---

## 8. Pagination echoes the un-clamped page number — Low

```
GET /api/opportunities/search?page=-1
  -> {"page":-1,"pageSize":20,"totalItems":60,"totalPages":3}   with 20 items (page 0's content)
GET /api/opportunities/search?page=999999
  -> {"page":999999,...,"totalPages":3}                          with 0 items
```

The request is clamped correctly for the query but the response reports what was asked for rather than what was served, so a client rendering "page N of 3" from the response shows a negative or out-of-range page. `pageSize` is clamped properly in both directions (`pageSize=100000` → 100, `pageSize=0` and `-5` → the default 20). Return the effective page number.

**Fixed.** `OpportunitySearchService` and `AvailabilityPostSearchService` now report the page actually served.

**Verification** — on the rebuilt container:

```
page=-1       -> "page":0      (was "page":-1)
page=1        -> "page":1
```

`page=999999` still echoes `999999` with `totalPages: 3` and no items — that page genuinely was served, it is simply past the end. Clamping it downwards would silently return a different page than the one asked for, which is worse.

---

## 9. Review errors reveal another user's booking state — Low

```
# an unrelated volunteer, against a booking belonging to someone else
GET  /api/bookings/{id}                        -> 403   correct
POST /api/reviews {bookingId: same id}         -> 409   "Only a completed booking can be reviewed"
```

The state check runs before the ownership check, so any authenticated caller can distinguish a completed booking from one that is not, for an arbitrary booking id. Exploiting it needs UUID guesses, hence Low. Check ownership first, then state, as the booking accept/decline paths already do.

**Fixed.** `ReviewService.create` now calls `requireInvolvement` before it looks at the booking's state, so a caller with no connection to the booking learns only that it is not theirs.

**Verification** — an unrelated volunteer against someone else's booking:

```
POST /api/reviews  ->  403  "This booking is not yours to review"     (was 409 "Only a completed booking can be reviewed")
```

`ReviewEligibilityUnitTest` asserts the message does not mention completion, so the ordering cannot silently revert.

---

## 10. Invalid geo parameters are silently accepted — Low

```
?lat=53.4&lng=-2.2&radiusKm=-10   -> 200, behaves as a zero radius (6 remote results only)
?lat=53.4&lng=-2.2&radiusKm=0     -> 200, same
?lat=999&lng=999                  -> 200, 6 results, all "distanceKm":null
```

Latitude outside −90..90, longitude outside −180..180, and a negative radius should be 400, not quietly treated as "matches nothing nearby". No injection risk — the query builder binds every value as a named parameter, confirmed by reading `OpportunitySearchQueryBuilder` and by probing `?q=' OR 1=1--`, which returns ordinary results.

**Fixed.** `OpportunitySearchController.validateGeo` rejects latitude outside −90..90, longitude outside −180..180 and a radius outside 1..1000 km, with the codes `search.latitude`, `search.longitude` and `search.radius`.

**Verification** — on the rebuilt container:

```
lat=999&lng=999                 400      lat=53.4&lng=-2.2&radiusKm=50   200
lat=53.4&lng=-2.2&radiusKm=-10  400      lng=500                         400
lat=53.4&lng=-2.2&radiusKm=0    400      radiusKm=99999                  400
```

---

## 11. Re-joining a waitlist silently no-ops — Low

```
POST /api/opportunity-slots/{id}/waitlist {"partySize":2}  -> 201
POST /api/opportunity-slots/{id}/waitlist {"partySize":5}  -> 201
-- database: 1 row, party_size = 2
```

The second call reports success and changes nothing, so a volunteer who tries to increase their party size believes it worked. Either update the existing entry or return 409.

**Fixed.** `BookingService.joinWaitlist` now updates the party size of an existing `WAITING` entry instead of returning success and changing nothing.

**Verification** — joining with 2, then with 5:

```
party_size in the database: 5      (was 2)
```

---

## 12. No Content-Security-Policy header — Low

`SecurityConfig` (`backend/src/main/java/com/giveday/security/SecurityConfig.java:87-93`) sets `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` and HSTS, but no CSP. Confirmed on the served responses. `docs/SECURITY.md:194-196` lists the headers it sets and does not claim CSP, so this is a gap rather than a false claim — but a public site rendering user-generated text should carry a CSP as defence in depth. A strict `default-src 'self'` policy would need an allowance for the OpenStreetMap tile host used by React Leaflet.

**Fixed.** `SecurityConfig` now sends a CSP, defaulting to `GiveDayProperties.Security.DEFAULT_CSP` and overridable through `GIVEDAY_SECURITY_CONTENTSECURITYPOLICY` (blank sends no policy).

**Verification** — on the rebuilt container:

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob: https://*.tile.openstreetmap.org; font-src 'self' data:;
  connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

`style-src` allows inline styles because Leaflet and React both set them on elements; scripts get no such latitude, which is the part that matters. The property is deliberately *not* listed in `application.yml`: a `${VAR:}` placeholder there would override the default with an empty string whenever the variable was unset, silently switching the header off.

---

---

## 14. The sole administrator of an organisation strands it by closing their account — High

*Found during the fix pass, not in the original sweep.*

**What happens.** The product already refuses to remove the last administrator from an organisation. Closing your account reaches exactly the same end state through a different door, and nothing checks.

```
(a) sole admin removes themselves via the members endpoint
    DELETE /api/organisations/{id}/members/{memberId}
      -> 409 member.last_admin
         "This is the only administrator. Make somebody else an administrator first."

(b) the same person closes their account instead
    DELETE /api/profile
      -> 204
```

Afterwards, on the seeded organisation "The Warm Welcome Project":

```
account status:                              DISABLED
ACTIVE admins whose account is still ACTIVE: 0
organisation status:                         VERIFIED
its live opportunities:                      3
```

**Impact.** The organisation keeps a verified badge and three publicly bookable listings, with nobody able to accept a request, reply to a volunteer, or take the listings down. Volunteers go on requesting places into a void. `VolunteerProfileService.deleteAccount` anonymises the user and never looks at their organisation memberships.

**Fixed.** `requireNotSoleOrganisationAdmin` in `VolunteerProfileService`, applying the same rule as the members endpoint and returning `409 account.last_admin`. The message names the organisations and says how to clear the blockage, because this does delay a closure the caller is entitled to make:

> You are the only administrator of *X*. Make somebody else an administrator first, or ask us to close the organisation, then close your account.

**A judgement call worth flagging.** Refusing is consistent with the existing rule and is the least surprising behaviour, but it does mean an account closure can be blocked by an organisation the user no longer wants. If closure needs to be unconditional for data-rights reasons, the alternative is to let it through and suspend the organisation in the same transaction — that keeps listings off the public site, but takes an action on the organisation the user never asked for. Worth a product decision; the current behaviour is the conservative one.

**Verification** — on the rebuilt container, as the sole administrator of the seeded
"Second Chance Furniture":

```
DELETE /api/organisations/{id}/members/{memberId}
  -> 409 member.last_admin        (unchanged - this door was always guarded)
DELETE /api/profile
  -> 409 account.last_admin
     "You are the only administrator of Second Chance Furniture. Make somebody else an
      administrator first, or ask us to close the organisation, then close your account."

account status:                ACTIVE   (untouched)
org still has an active admin: 1
```

`ProfileAndProtocolIntegrationTest` covers both sides — refused while sole admin, and allowed
once a second administrator exists.

---

## What was verified as working

These were tested and behaved correctly. Worth keeping in mind so nobody "fixes" them.

**No capacity oversell under concurrency.** Eight volunteers requested two places each on a slot with capacity 4, then all eight were accepted concurrently:

```
accept statuses: 200 200 409 409 409 409 409 409
final state:     ACCEPTED 2 bookings / 4 places, REQUESTED 6
slot capacity 4, bookedCount 4, remainingCapacity 0, bookable false
```

Exactly at capacity, no oversell, losers rejected cleanly.

**Authorisation and multi-tenancy.** No IDOR found. Admin endpoints 403 for volunteer and organisation roles and 401 anonymously. An organisation admin is 403 on another organisation's opportunities, bookings, members, invitations and slot management. Cross-user access to bookings, conversations, availability posts, saved searches, invitations, notifications and media is refused. Volunteer contact details stay hidden (`"shared":false,"email":null`) even for a verified organisation when the volunteer has not opted in, and an unverified organisation is 403 on volunteer availability search.

*(Two apparent IDORs during testing turned out to be test-data mistakes — a saved search and an invitation that actually belonged to the account under test. Both were re-verified against records owned by a third party and correctly refused.)*

**Input validation.** Search survived 31 malformed and boundary inputs with no 500s: bad enums, non-UUIDs, malformed bbox and dates all return 400; inverted date and duration ranges return empty results. Bookings reject `partySize` 0 and negative (400), over-capacity and over-group-size (422), a slot from a different opportunity (400), a nonexistent slot (404) and duplicates (422). Slots reject an end before the start, past dates and `minAttendance` above capacity (422), and duplicate date/times (409). Availability posts reject inverted date ranges and past expiry (422). Reviews clamp ratings to 1–5 (422), refuse the wrong direction (403), refuse uncompleted bookings and duplicates (409).

**Media upload.** A PHP payload named `.png` (400), an SVG containing `<script>` (400), an HTML file (400) and a 12 MB file (413) are all rejected; magic bytes are checked rather than the extension. Valid uploads are re-encoded (a PNG came back as `image/jpeg`), start at `PENDING_APPROVAL`, and are 404 to anonymous callers until approved. Approved files serve with `nosniff`, `Content-Disposition: inline` and the correct type.

**XSS.** `<img src=x onerror=alert(1)>` submitted as a message is stored verbatim and rendered as visible text — 0 injected elements in the DOM, 0 dialogs. `dangerouslySetInnerHTML` and `.innerHTML` appear nowhere in `frontend/src`.

**Moderation pipeline.** Draft → submit → admin approve → public search works end to end for opportunities, organisations and availability posts, and nothing appears publicly before approval. A material edit to an approved listing sets `returnedToPendingApproval: true` and removes it from public search until re-approved. The audit trail recorded every admin action taken during this session with actor, action, entity and reason.

**Auth.** Login rate limiting (429 after 12 attempts), no account enumeration (registering an existing address returns 201 with an opaque id; login failures are uniform), session cookie `HttpOnly`, CSRF enforced on mutations (login and registration deliberately exempt and rate limited instead), self-suspension blocked (409), self-demotion from platform admin blocked, swagger disabled under the prod profile, and `/api/**` defaulting to `authenticated()` before the SPA catch-all.

**Auth token flows** (probed in the second pass). Password reset tokens are stored hashed, not in the clear; a bogus reset or verification token is `400`; changing a password requires the current one and rejects a weak replacement. Self-demotion from organisation administrator is allowed while another administrator remains, and refused when it would leave none.

**Data rights.** `GET /api/profile/export` returns the caller's account, profile, preferences, bookings, availability posts, saved searches and favourites as an attachment.

**Performance.** No degradation at 24 concurrent connections; no N+1 (search hydrates via `findDetailByIds`, `findCardImages` and `findBookedCapacityBySlotIds` batch queries).

| Endpoint | p50 | p95 | max |
|---|---|---|---|
| search, no filters | 23.9 ms | 34.7 ms | 36.4 ms |
| search, text + geo + filters | 10.8 ms | 18.3 ms | 26.1 ms |
| map viewport | 11.2 ms | 16.7 ms | 19.6 ms |
| opportunity detail | 7.0 ms | 12.0 ms | 18.2 ms |
| search text + geo @ c=24 | 11.9 ms | 17.0 ms | 25.4 ms |

Caveat: 60 searchable opportunities. This shows no pathological queries; it is not a scale test.

**Re-measured after the fixes**, because `AccountStatusFilter` adds one indexed primary-key
lookup to every authenticated `/api` request and that is worth checking rather than assuming:

| Endpoint | p50 | p95 |
|---|---|---|
| search, no filters (anonymous) | 19.7 ms | 22.5 ms |
| search, text + geo + filters | 8.9 ms | 12.4 ms |
| opportunity detail | 5.2 ms | 6.1 ms |
| `GET /api/notifications` (authenticated) | 3.5 ms | 4.5 ms |
| `GET /api/profile` (authenticated) | 3.7 ms | 5.2 ms |
| `GET /api/bookings/mine` (authenticated) | 27.3 ms | 30.5 ms |

No regression — the public numbers match or beat the pre-fix baseline, and the filter's extra
query does not show above the noise. Anonymous requests skip it entirely (no principal, no
lookup).

---

## Test coverage gap

The committed Playwright suite passed 46/46 (1 skipped) in 2.4 minutes, green, **while findings 1-7 were all present**. It drives the three demo accounts through happy paths and never asserted:

- that `/profile` loads for a non-volunteer account (finding 1)
- that an organisation can be created through the UI at all (finding 2)
- what a suspended user's open session can still do (finding 3)
- that a slot flagged `bookable` can actually be booked (finding 5)
- any negative case against the moderation transitions (finding 6)

**Closed.** 24 tests were added, all of which fail against the code as it was:

| Test | Guards |
|---|---|
| `ProfileAndProtocolIntegrationTest` (8) | Profile/preferences created on read; 405 with `Allow`; 415; 401-before-405 ordering; last-admin account closure both ways |
| `AccountAndProxyTrustIntegrationTest` (5) | Suspension refuses reads and writes on an open session; `/api/auth/me` still reachable; `X-Forwarded-For` buys no fresh bucket; and an assertion that the rate limit under test is actually switched on |
| `ModerationTransitionIntegrationTest` (6) | Draft cannot be approved/rejected/returned, for opportunities and organisations; submitted records still approve; suspend still works on live records |
| `SlotBookabilityIntegrationTest` (4) | `bookable` agrees with the booking endpoint across the notice boundary; the reason is reported |
| `ReviewEligibilityUnitTest` (+1) | A stranger is refused before the booking's state is revealed |
| `Home.test.tsx` (+2) | Both organisation call-to-action paths reach `/org/new` |

The `AccountAndProxyTrustIntegrationTest` premise assertion is the one to keep: without it, a lapsed property override would make the `X-Forwarded-For` test pass every request and look like a fix that worked.

### Test fixture exhaustion — `flow8-leave-a-review`

The test asserts on a shared, exhaustible piece of seed data and cannot recreate it:

```js
const pending = await (await api.get('/api/reviews/pending')).json();
expect(items.length > 0, 'the demo data should leave a completed session awaiting a review').toBe(true);
```

The demo seed leaves exactly **one** completed booking awaiting a review (`GD-100100`). The test is careful — its own comment explains that it deletes the review at the end so the pool does not shrink per run — but that only protects it from itself. During this session a single review was posted to that booking through the API. `/api/reviews/pending` went to zero, and the test then failed on its first assertion on every subsequent run:

```
=== RUN 2 ===  1 failed (flow8-leave-a-review), 45 passed  (3.3m)
=== RUN 3 ===  1 failed (flow8-leave-a-review), 45 passed  (2.2m)
```

Deleting that one review restored the fixture and flow8 passed again. So anything that consumes the last reviewable booking — a developer clicking through the UI, a parallel test run, a demo — silently breaks this test until the database is reseeded, and the failure message ("the demo data should leave a completed session awaiting a review") points at the seed rather than at the real cause.

**Fixed, on both sides.** A completed booking cannot be manufactured through the API — completion requires the date to have passed — so the fix widens the pool and makes the failure honest:

- `DemoDataGenerator` now reserves **four** unreviewed sessions for the headline demo volunteer rather than one (`DEMO_VOLUNTEER_REVIEWABLE`), so ordinary use does not empty it.
- The test now `test.skip`s with the real reason when the pool is empty, instead of failing with a message that blames the seed:
  *"No completed session is awaiting a review. The demo pool has been used up — rebuild the database (docker compose down -v, then reseed) to restore it."*

**Verification** — after a clean reseed (`docker compose down -v`, rebuild):

```
pending reviews: 4
  GD-100100 Community garden morning in London
  GD-100104 Canal clean-up day in Manchester
  GD-100130 Remote fundraising research in London
  GD-100108 Food bank sorting and packing in Birmingham
```

---

## A note on running the Playwright suites on this machine

The committed suite failed one test per run, a *different* one each time, all of which passed
in isolation. It was not the application and not the fixes:

```
npx playwright test                 -> 44-46 passed, 1-2 failed (varying)
npx playwright test --trace=off     -> 46 passed, 1 skipped, 0 failed
```

Two separate environmental causes, neither of them the application:

1. **Trace artifacts on the `Z:` drive.** The failures carried
   `ENOENT: no such file or directory, open '.../test-results/.playwright-artifacts-0/traces/...'`
   — Playwright's trace writer losing its own files. `trace: 'retain-on-failure'` in
   `playwright.config.ts` does not survive this drive reliably.
2. **Docker stopping mid-run.** One later failure was
   `net::ERR_CONNECTION_REFUSED at http://localhost:8081/signin`. Every container had exited
   with 143 (SIGTERM) at the same moment — including one this session never touched — so the
   Docker host went away, not the app.

Run with `--trace=off` on this machine, and check `docker ps` before believing a failure.
The tell for both is that the failing test changes between runs and passes on its own.

Worth knowing because chasing it the other way round — assuming an intermittent failure is a
product bug — costs a lot of time.

---

## Reproduction assets

Added under `e2e/tests-qa/`, run with a separate config so `npm test` is unchanged:

```bash
cd e2e && GIVEDAY_BASE_URL=http://localhost:8081 \
  npx playwright test --config=playwright.qa.config.ts
```

| File | Covers |
|---|---|
| `route-sweep.spec.ts` | Every authenticated route for all three roles; reports HTTP ≥ 400, console errors and visible error states. Reproduces finding 1. |
| `new-org-journey.spec.ts` | Follows the "Register your organisation" CTA and enumerates every organisation-related link. Reproduces finding 2. |
| `notice-repro.spec.ts` | Selects and submits a slot inside the notice window. Reproduces finding 5. |
| `ui-deep.spec.ts` | Booking panel vs API agreement, organisation opportunity listing vs API, and XSS rendering. |
| `csp-check.spec.ts` | That the CSP added for finding 12 blocks nothing the app needs — it counts rendered OpenStreetMap tiles and asserts zero CSP violations, which is the one way that change could break a page silently. |

All of them now resolve organisation and opportunity ids at run time. They originally hardcoded ids from the database they were written against, which made them silently useless after a reseed — worth knowing if you add another.

Most are reporting harnesses: they print what they find and always pass, which is what made them useful for the original sweep. They were kept as-is rather than converted to assertions, because the permanent guards now live in the backend suite (see **Test coverage gap**) where they run on every build. The route sweep in particular is worth running after any change to the authenticated routes — it is the cheapest way to catch a repeat of finding 1.

## Files changed

**Backend — new**

| File | Why |
|---|---|
| `security/AccountStatusFilter.java` | Re-checks account status per request (3) |
| `security/PeerAddressFilter.java` | Records the true socket peer before `ForwardedHeaderFilter` rewrites it (4) |

**Backend — changed**

| File | Findings |
|---|---|
| `service/VolunteerProfileService.java` | 1, 14 — create-on-read; last-admin guard on closure |
| `service/BootstrapAdminService.java` | 1 — creates the profile row |
| `seed/DemoDataGenerator.java` | 1, 13 — profile per account; 4 reviewable sessions |
| `api/AuthController.java` | 4 — trusted-proxy check, per-email reset bucket |
| `config/GiveDayProperties.java` | 4, 12 — `trustedProxies`, `contentSecurityPolicy` |
| `security/SecurityConfig.java` | 3, 4, 12 — filter wiring and CSP |
| `mapper/OpportunityMapper.java`, `dto/OpportunitySlotResponse.java` | 5 — `bookable` and `notBookableReason` |
| `service/OpportunityService.java`, `admin/AdminOrganisationService.java`, `admin/AdminAvailabilityPostService.java` | 6 — moderation state guards |
| `support/GlobalExceptionHandler.java` | 7 — 405 / 415 / 406 |
| `search/OpportunitySearchService.java`, `search/AvailabilityPostSearchService.java` | 8 — effective page |
| `service/ReviewService.java` | 9 — ownership before state |
| `api/OpportunitySearchController.java` | 10 — geo validation |
| `service/BookingService.java` | 11 — waitlist party size |
| `resources/application.yml` | 4, 12 — config keys |

**Frontend**

| File | Findings |
|---|---|
| `pages/org/NewOrganisation.tsx` *(new)*, `routes.tsx` | 2 — the organisation form and its route |
| `pages/public/Home.tsx`, `components/layout/AppShell.tsx`, `pages/public/Register.tsx`, `pages/volunteer/Dashboard.tsx` | 2 — the four entry points |
| `pages/volunteer/Profile.tsx` | 1 — 404 renders the empty form |
| `components/opportunities/BookingPanel.tsx`, `api/slots.ts`, `pages/public/OpportunityDetail.tsx` | 5 — reason labels and the notice hint |

**Tests** — `ProfileAndProtocolIntegrationTest`, `AccountAndProxyTrustIntegrationTest`,
`ModerationTransitionIntegrationTest`, `SlotBookabilityIntegrationTest` (new);
`SecurityHardeningIntegrationTest`, `ReviewEligibilityUnitTest`, `Home.test.tsx`,
`BookingPanel.test.tsx`, `BookingCard.test.tsx`, `flow8-leave-a-review.spec.ts` (updated).

**Docs** — `SECURITY.md` (suspension, CSP), `API.md` (error codes, pagination, rate limits,
geo validation), `IMPLEMENTATION_STATUS.md`, `README.md`, `.env.example`, `docker-compose.yml`.

---

## Test data

The database was rebuilt from empty (`docker compose down -v`, then a rebuild with
`CREATE_WITH_DUMMY_DATA=true`) as the final verification step, so **no QA test data remains**.
That reseed is also what proved the two seeder fixes: 94 users, 0 missing a profile row, and
4 reviewable sessions for the demo volunteer.

One thing to know if you run the destructive probes again: the report's own testing stranded
the seeded organisation "The Warm Welcome Project" by closing its sole administrator's account
(finding 14), and left several throwaway accounts behind. Both were cleared by the reseed. The
last-admin guard now prevents the first of those from happening again.
