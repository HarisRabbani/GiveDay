# GiveDay data model

This document describes the schema defined in
`backend/src/main/resources/db/migration/V1__initial_schema.sql`,
`V2__reference_data.sql` and `V3__search_indexes.sql`, with `V4`-`V6` adding the booking duplicate guard, role moderation actions and waitlist promotion — 47 tables in total. It
explains intent, not just structure; see those files for exact column
definitions, and [`ARCHITECTURE.md`](./ARCHITECTURE.md) for how the schema is
queried and evolved.

Conventions used throughout: every primary key is an application-assigned
`uuid`; every mutable table carries `created_at`/`updated_at` `timestamptz`
columns and most carry an optimistic-locking `version bigint`; enumerated
columns are `varchar` with a database `CHECK` constraint defining the
permitted values, mapped in Java with `@Enumerated(EnumType.STRING)`.

<a id="coordinates"></a>
**Coordinates.** Every location — organisations, opportunities, volunteer
profiles, availability posts — stores `latitude`/`longitude` as plain
`numeric(9, 6)` columns (roughly 11 cm of precision, far finer than the data
actually needs). Volunteer and availability-post locations are deliberately
**coarse**: a `postcode_area` (e.g. `"SW1A"`, not a full postcode) and a
derived point, never a street address, because a private individual's exact
home address is not needed for distance search and should not be stored. An
organisation's or opportunity's location, by contrast, is a public venue
address, so it is stored in full.

---

## 1. Identity and organisations

```mermaid
erDiagram
    APP_USER ||--o{ USER_PLATFORM_ROLE : has
    APP_USER ||--|| USER_NOTIFICATION_PREFERENCE : configures
    APP_USER ||--o{ EMAIL_VERIFICATION_TOKEN : requests
    APP_USER ||--o{ PASSWORD_RESET_TOKEN : requests
    APP_USER ||--o| VOLUNTEER_PROFILE : extends
    APP_USER ||--o{ ORGANISATION_MEMBER : belongs_to
    APP_USER ||--o{ ORGANISATION : creates

    ORGANISATION ||--o{ ORGANISATION_MEMBER : has
    ORGANISATION ||--o{ ORGANISATION_IMAGE : displays
    ORGANISATION ||--o| MEDIA_ASSET : logo

    VOLUNTEER_PROFILE ||--o{ VOLUNTEER_PROFILE_ACTIVITY_TYPE : prefers
    VOLUNTEER_PROFILE ||--o{ VOLUNTEER_PROFILE_CAUSE_TYPE : prefers
    ACTIVITY_TYPE ||--o{ VOLUNTEER_PROFILE_ACTIVITY_TYPE : tagged_by
    CAUSE_TYPE ||--o{ VOLUNTEER_PROFILE_CAUSE_TYPE : tagged_by

    ORGANISATION_IMAGE }o--|| MEDIA_ASSET : uses

    APP_USER {
        uuid id PK
        varchar email
        varchar status
    }
    ORGANISATION {
        uuid id PK
        varchar name
        varchar slug
        varchar status
        varchar organisation_type
    }
    ORGANISATION_MEMBER {
        uuid id PK
        uuid organisation_id FK
        uuid user_id FK
        varchar org_role
        varchar status
    }
    VOLUNTEER_PROFILE {
        uuid user_id PK_FK
        varchar postcode_area
        numeric latitude
        numeric longitude
        int travel_radius_km
        boolean discoverable
    }
    MEDIA_ASSET {
        uuid id PK
        varchar storage_key
        varchar moderation_status
    }
```

### `app_user`
The account record for every person on the platform — volunteers, organisation
staff and platform admins alike. A single table rather than separate volunteer
and staff tables because the same person can hold more than one role (e.g. a
charity employee who also volunteers personally elsewhere), and because
authentication, password reset and email verification are identical regardless
of role. Email is compared case-insensitively (`ux_app_user_email_lower`, a
unique index on `lower(email)`), so `Jane@Example.com` and
`jane@example.com` are the same account. `anonymised_at` supports account
deletion that preserves referential integrity for historic bookings and reviews
while scrubbing personal data.

### `user_platform_role`
A many-to-many join between `app_user` and the three platform roles
(`VOLUNTEER`, `ORGANISATION`, `PLATFORM_ADMIN`). A user can hold more than one —
this is what lets the same account manage an organisation and separately book
opportunities as an individual.

### `user_notification_preference`
One row per user, one boolean per notification category (bookings, messages,
invitations, saved searches, reminders, moderation, reviews) plus a master
`email_enabled` switch. Every email-sending workflow checks the relevant column
before sending, rather than each feature inventing its own opt-out.

### `email_verification_token` / `password_reset_token`
Single-use tokens, each stored only as a **hash** (`token_hash`) so that a
database compromise does not itself hand out working tokens — the plaintext
token exists only in the email sent to the user. Both carry `expires_at` and
`used_at`, so validity is "not expired and not yet used", checked at
verification time rather than deleted-on-use (deletion would lose the audit
trail of what was issued).

### `organisation`
A charity, community group, social enterprise, CIC, public-sector body or other
organisation that publishes opportunities or receives availability-post
invitations. Carries its own address and coarse geocoding (for
organisation-centric search and display), a computed `rating_average`/
`rating_count` (denormalised from `review`, recomputed on review
publish/removal — see §4), and the verification workflow fields
(`verification_notes`, `verification_submitted_at`, `verified_at`,
`rejected_at`). `last_confirmed_at` is a light-touch "this organisation still
exists and is active" signal, distinct from the per-opportunity freshness
mechanism in §2.

### `organisation_member`
Membership of a user in an organisation, with an `org_role` (`ADMIN` or
`MEMBER`) and a `status` (`ACTIVE`, `INVITED`, `SUSPENDED`, `REMOVED`). Kept as
its own table rather than a single `owner_user_id` column on `organisation`
because organisations are run by teams, not individuals, and because
`ADMIN`-vs-`MEMBER` needs to gate who can edit organisation settings versus who
can merely publish opportunities on its behalf.

### `organisation_image`
Gallery images for an organisation's public profile — a join between
`organisation` and `media_asset` carrying a caption and `sort_order`.

### `volunteer_profile`
The one-to-one extension of `app_user` for volunteers: home town, coarse
location (`postcode_area` + `latitude`/`longitude`), `travel_radius_km`, free-text
bio and skills, accessibility notes, and three privacy toggles —
`discoverable` (whether the profile can surface in organisation search at
all), `share_contact_with_verified` (whether contact details are exposed once
an invitation is accepted), and `participate_in_reputation` (whether the
volunteer is named in review attribution). The primary key is `user_id` itself,
not a separate id, because the relationship to `app_user` is strictly
one-to-one and optional (a user only gets a row here once they opt into the
reverse marketplace).

### `volunteer_profile_activity_type` / `volunteer_profile_cause_type`
Many-to-many preference tags linking a volunteer profile to the shared
`activity_type` and `cause_type` reference tables (§reference data, below),
used both to personalise opportunity recommendations and to match availability
posts against organisation searches.

### `media_asset`
Every uploaded file (opportunity photos, organisation logos and gallery
images) is one row here, independent of what it is attached to — it is declared
before `organisation` in the migration precisely because both organisations and
opportunities reference it. `storage_key` is the opaque key `MediaStorage`
generates (see `ARCHITECTURE.md` §9); `moderation_status` gates whether the
file is served publicly (`PENDING_APPROVAL`, `APPROVED`, `REJECTED`).

### Reference data: `activity_type`, `cause_type`, `physical_level`, `report_reason`
Shared lookup tables populated once by `V2__reference_data.sql` with fixed
literal UUIDs (`activity_type`/`cause_type`) or natural string keys
(`physical_level`, `report_reason`), so that seed data, tests and future
migrations can reference a specific row without a lookup round-trip. They are
reused across opportunities, volunteer profiles, availability posts and saved
searches — one canonical list of activities and causes for the whole
platform, not a copy per feature.

---

## 2. Opportunities, slots, bookings and waitlist

```mermaid
erDiagram
    ORGANISATION ||--o{ OPPORTUNITY : publishes
    OPPORTUNITY ||--o{ OPPORTUNITY_SLOT : offers
    OPPORTUNITY ||--o{ OPPORTUNITY_IMAGE : displays
    OPPORTUNITY ||--o{ OPPORTUNITY_SKILL : requires
    OPPORTUNITY ||--o{ OPPORTUNITY_ACTIVITY_TYPE : tagged
    OPPORTUNITY ||--o{ OPPORTUNITY_CAUSE_TYPE : tagged
    ACTIVITY_TYPE ||--o{ OPPORTUNITY_ACTIVITY_TYPE : tags
    CAUSE_TYPE ||--o{ OPPORTUNITY_CAUSE_TYPE : tags

    OPPORTUNITY_SLOT ||--o{ BOOKING : receives
    OPPORTUNITY_SLOT ||--o{ WAITLIST_ENTRY : queues
    OPPORTUNITY ||--o{ BOOKING : "booked via slot"
    APP_USER ||--o{ BOOKING : organises
    APP_USER ||--o{ WAITLIST_ENTRY : joins
    BOOKING ||--o{ BOOKING_REMINDER : triggers
    OPPORTUNITY ||--o{ OPPORTUNITY_RECONFIRM_REMINDER : triggers

    OPPORTUNITY {
        uuid id PK
        uuid organisation_id FK
        varchar moderation_status
        boolean remote
        varchar cost_type
        text search_text
    }
    OPPORTUNITY_SLOT {
        uuid id PK
        uuid opportunity_id FK
        date slot_date
        time start_time
        time end_time
        int capacity
        varchar status
    }
    BOOKING {
        uuid id PK
        varchar reference
        uuid slot_id FK
        uuid organiser_user_id FK
        int party_size
        varchar status
    }
    WAITLIST_ENTRY {
        uuid id PK
        uuid slot_id FK
        uuid user_id FK
        varchar status
    }
```

### `opportunity`
The core listing: everything a volunteer or team needs to decide whether to
apply, structured as explicit columns rather than free text, because Journey A
search filters on nearly every one of them (schedule type, environment,
physical level, cost type, group size bounds, accessibility, transport,
minimum age, DBS/training requirements). `search_text` is a maintained
denormalisation — the application concatenates title, summary, description,
organisation name and activity/cause labels into it on every save, purely so
that a single GIN index (`ix_opportunity_search_text` in `V3`) can serve
free-text search without re-deriving that text at query time. The
`opportunity_location_chk` constraint (`remote OR (latitude IS NOT NULL AND
longitude IS NOT NULL)`) is the schema itself enforcing that a non-remote
listing is always placeable on the map — distance search has nothing to fall
back to otherwise.

### `opportunity_activity_type` / `opportunity_cause_type` / `opportunity_skill`
Many-to-many tagging against the shared reference tables, plus a
free-text `opportunity_skill` list (each row optionally `required`) for
skills specific enough that they do not belong in a fixed reference table.

### `opportunity_image`
Gallery images for an opportunity, with `primary_image` marking the one shown
in search result cards.

### `opportunity_slot`
**Slots are materialised, concrete rows — one per actual date/time/capacity
combination — rather than computed on the fly from a recurrence rule.** For a
`RECURRING` opportunity, the application generates the individual slot rows up
front (e.g. every Tuesday for the next three months) instead of storing "every
Tuesday" and expanding it at query time. This trades a larger table for a much
simpler and more correct booking model: a booking references one immutable
`opportunity_slot.id`, capacity belongs unambiguously to that one row, and
changing next Tuesday's capacity can never accidentally ripple into every other
Tuesday's bookings the way editing a recurrence rule in place would.
`min_attendance` (optional) lets an organisation flag a slot that should be
cancelled if too few people book. `waitlist_enabled` controls whether
`waitlist_entry` rows are accepted once the slot fills.

### `booking`
A request to attend one specific slot, made by one `organiser_user_id` (an
individual volunteer, or the person organising a team/company outing —
`company_name`/`team_name` are filled in for the latter) for `party_size`
people. The lifecycle is a request/response flow, not an instant reservation
(see status transitions below) — `opportunity_slot.capacity` is never
decremented directly; remaining capacity is always computed by counting
`ACCEPTED` bookings against it (see `ARCHITECTURE.md` §7), which is why
`ix_booking_accepted_by_slot` is a partial index specifically on
`status = 'ACCEPTED'`. `reference` is a short human-readable code shown to the
volunteer (for VTO confirmation and support enquiries) separate from the
internal UUID.

### `waitlist_entry`
When a slot is full, a volunteer can join its waitlist instead of being
rejected outright. `status` tracks `WAITING` → `INVITED` (a space freed up and
this entry was offered it) → `CONVERTED` (they took it and a `booking` now
exists) or `CANCELLED`.

### `booking_reminder`
One row per reminder actually sent for a booking (`reminder_kind` distinguishes
e.g. the 7-day and 1-day reminders configured by
`giveday.reminders.days-before`). The unique constraint
(`ux_booking_reminder`) is what stops the scheduled reminder job from ever
sending the same reminder twice if it reruns.

### `opportunity_reconfirm_reminder`
The equivalent bookkeeping for the freshness mechanism (`ARCHITECTURE.md` §8):
one row per reminder cycle sent to an organisation nudging them to reconfirm an
opportunity is still running, so the reminder is never duplicated.

---

## 3. Availability posts, invitations and messaging

```mermaid
erDiagram
    APP_USER ||--o{ AVAILABILITY_POST : creates
    AVAILABILITY_POST ||--o{ AVAILABILITY_POST_WEEKDAY : recurs_on
    AVAILABILITY_POST ||--o{ AVAILABILITY_POST_ACTIVITY_TYPE : tagged
    AVAILABILITY_POST ||--o{ AVAILABILITY_POST_CAUSE_TYPE : tagged
    AVAILABILITY_POST ||--o{ AVAILABILITY_POST_SKILL : lists

    ORGANISATION ||--o{ INVITATION : sends
    OPPORTUNITY ||--o{ INVITATION : proposes
    OPPORTUNITY_SLOT |o--o{ INVITATION : "optionally for"
    AVAILABILITY_POST ||--o{ INVITATION : answers
    APP_USER ||--o{ INVITATION : receives
    INVITATION |o--o| CONVERSATION : opens
    INVITATION |o--o| BOOKING : "accepted into"

    CONVERSATION ||--o{ CONVERSATION_PARTICIPANT : includes
    CONVERSATION ||--o{ MESSAGE : contains
    APP_USER ||--o{ CONVERSATION_PARTICIPANT : joins
    APP_USER ||--o{ MESSAGE : sends
    APP_USER ||--o{ USER_BLOCK : blocks

    AVAILABILITY_POST {
        uuid id PK
        uuid creator_user_id FK
        varchar post_type
        varchar status
        date available_from
        date available_to
        date expires_at
    }
    INVITATION {
        uuid id PK
        uuid organisation_id FK
        uuid opportunity_id FK
        uuid availability_post_id FK
        uuid recipient_user_id FK
        varchar status
        timestamptz expires_at
    }
    CONVERSATION {
        uuid id PK
        uuid organisation_id FK
        uuid opportunity_id FK
        uuid booking_id FK
        uuid availability_post_id FK
    }
    MESSAGE {
        uuid id PK
        uuid conversation_id FK
        uuid sender_user_id FK
        text body
    }
```

### `availability_post`
The heart of Journey B (the reverse marketplace): a volunteer or team
publishing "we are free, here is what we want to do, come and find us" instead
of searching listings themselves. Structurally it mirrors `opportunity` where
it makes sense to (activity/cause tags, environment/physical preferences,
coarse location + radius) but the fields are framed as *preferences* rather
than *facts about a fixed venue* — `budget_preference`, `environment_preference`
and `physical_preference` all default to `ANY`, because a post is a flexible
statement of availability, not a listing with a firm location and time.
`expires_at` is mandatory (unlike an opportunity, a stale availability post is
actively misleading to search, so it is time-boxed from creation) and drives
the automatic expiry job.

### `availability_post_weekday`
Optional weekday recurrence (values `1`–`7`) for a volunteer who is free "every
Tuesday and Thursday" within their `available_from`/`available_to` window,
rather than one specific date.

### `availability_post_activity_type` / `availability_post_cause_type` / `availability_post_skill`
The same tagging pattern as opportunities, against the same shared reference
tables — this symmetry is what lets organisation search match a post against
opportunities/interests using one shared vocabulary rather than two.

### `invitation`
An organisation's response to discovering an availability post: an invitation
to a specific `opportunity` (optionally a specific `slot_id`, if the
organisation already has a time in mind) sent to the post's
`recipient_user_id`. Carries its own `expires_at` (defaulted from
`giveday.invitations.default-ttl-days`) independent of the post's own expiry,
since an invitation is a separate, time-boxed offer. Acceptance is what creates
the linked `booking` (`invitation.booking_id`) — an invitation does not book
capacity by itself. `conversation_id` links to a conversation opened for
this invitation, so the back-and-forth about it happens in the ordinary
messaging system rather than a bespoke invitation-comment thread.

### `conversation` / `conversation_participant` / `message`
A general-purpose messaging system, deliberately not booking-specific: a
`conversation` optionally links to an `organisation`, `opportunity`,
`booking` and/or `availability_post` (any subset, including none, though in
practice every conversation is created with at least one), so the same
messaging tables serve pre-booking enquiries, post-invitation discussion and
in-booking logistics without three separate schemas. `conversation_participant`
tracks `last_read_at` per participant for unread counts.
`message.deleted_at` is a soft delete — a retracted message's content is
hidden, not erased, preserving the thread's structure and any moderation
trail.

### `user_block`
A one-directional block from `blocker_user_id` to `blocked_user_id`
(`blocker_user_id <> blocked_user_id` is enforced by a check constraint), used
to prevent new conversations or messages between the two in the blocking
direction.

---

## 4. Reviews, favourites, saved searches, notifications, reports and moderation

```mermaid
erDiagram
    BOOKING ||--o{ REVIEW : produces
    APP_USER ||--o{ REVIEW : authors
    ORGANISATION ||--o{ REVIEW : "reviewed via"
    OPPORTUNITY ||--o{ REVIEW : "reviewed via"

    APP_USER ||--o{ FAVOURITE_OPPORTUNITY : favourites
    APP_USER ||--o{ FAVOURITE_ORGANISATION : favourites
    OPPORTUNITY ||--o{ FAVOURITE_OPPORTUNITY : favourited_by
    ORGANISATION ||--o{ FAVOURITE_ORGANISATION : favourited_by

    APP_USER ||--o{ SAVED_SEARCH : saves
    SAVED_SEARCH ||--o{ SAVED_SEARCH_ACTIVITY_TYPE : filters_on
    SAVED_SEARCH ||--o{ SAVED_SEARCH_CAUSE_TYPE : filters_on
    SAVED_SEARCH ||--o{ SAVED_SEARCH_MATCH : "already notified"
    OPPORTUNITY ||--o{ SAVED_SEARCH_MATCH : matched

    APP_USER ||--o{ NOTIFICATION : receives
    APP_USER ||--o{ CONTENT_REPORT : files
    REPORT_REASON ||--o{ CONTENT_REPORT : categorises
    APP_USER ||--o{ MODERATION_ACTION : performs

    REVIEW {
        uuid id PK
        uuid booking_id FK
        varchar direction
        int overall_rating
        varchar status
    }
    SAVED_SEARCH {
        uuid id PK
        uuid user_id FK
        boolean alerts_enabled
    }
    NOTIFICATION {
        uuid id PK
        uuid user_id FK
        varchar type
        timestamptz read_at
    }
    CONTENT_REPORT {
        uuid id PK
        uuid reporter_user_id FK
        varchar entity_type
        uuid entity_id
        varchar status
    }
    MODERATION_ACTION {
        uuid id PK
        uuid admin_user_id FK
        varchar entity_type
        uuid entity_id
        varchar action
    }
```

### `review`
Reviews exist **only against a `booking`**, and only one review is possible per
`(booking_id, direction)` pair (`ux_review_booking_direction`) — a review is
evidence that the volunteering actually happened, not a general-purpose comment
a stranger could leave. `direction` (`VOLUNTEER_TO_ORGANISATION` or
`ORGANISATION_TO_VOLUNTEER`) determines which sub-rating columns apply:
communication/organisation/accuracy for a volunteer reviewing an organisation;
reliability/preparedness for an organisation reviewing a volunteer.
`organisation.rating_average`/`rating_count` and
`opportunity.rating_average`/`rating_count` are denormalised aggregates
recomputed whenever a review is published or removed, so the public listing and
profile pages never need to aggregate `review` at read time.

### `favourite_opportunity` / `favourite_organisation`
Simple bookmarking join tables, each with a uniqueness constraint so the same
user cannot favourite the same target twice.

### `saved_search`
Captures an entire discovery search (text query, location + radius, dates,
time of day, group size, cost filter, environment, physical level, and the
accessibility/corporate-friendly/remote-only/duration-range flags) as a
reusable, nameable filter set, with its own activity-type and cause-type
associations (`saved_search_activity_type`, `saved_search_cause_type`) mirroring
the same tagging pattern used everywhere else. `alerts_enabled` opts a saved
search into the scheduled matching job.

### `saved_search_match`
Exists purely so the saved-search alert job is idempotent: each
`(saved_search_id, opportunity_id)` pair that has already triggered a
notification is recorded here (`ux_saved_search_match`), so a re-run of the
job — whether the next scheduled run or a retry after a failure — never emails
the same match to the same user twice.

### `notification`
In-app notifications for any event a user should see (booking updates,
invitations, messages, moderation outcomes, review activity, saved-search
matches). `entity_type`/`entity_id` point back at whatever triggered it,
`link_url` is where clicking the notification should navigate, and `read_at`
(nullable) is the read/unread flag — `ix_notification_unread` is a partial
index specifically on the unread case, since that is the one query the
notification bell runs constantly.

### `content_report`
A user-filed report against an organisation, opportunity, availability post,
review, message or user (`entity_type`/`entity_id`, generic rather than a
foreign key per target, because one report table serving six different target
types is simpler than six near-identical report tables). `reason_code`
references the shared `report_reason` lookup. `status` tracks the admin triage
workflow.

### `moderation_action`
The audit trail for every admin decision — approvals, rejections, change
requests, suspensions, archives, restores — against any moderatable entity,
recording who (`admin_user_id`), what changed (`previous_state`/`new_state`)
and why (`reason`). This is what makes platform moderation accountable after
the fact, independent of whatever the current state of the entity happens to
be.

### `app_seed_run`
Not domain data — operational bookkeeping for the demo-data seeding process.
One row per completed seed run (`seed_id` + `seed_version`), written in the
same transaction as the seed data itself, so a seed run that fails partway
through leaves no success marker and can be safely retried without producing
duplicate demo data.

---

## 5. Status value sets and transitions

### Organisation status (`organisation.status`)
Values: `DRAFT`, `PENDING_VERIFICATION`, `CHANGES_REQUESTED`, `VERIFIED`,
`REJECTED`, `SUSPENDED`.

```
DRAFT ──submit for verification──> PENDING_VERIFICATION
PENDING_VERIFICATION ──admin approves──> VERIFIED
PENDING_VERIFICATION ──admin rejects──> REJECTED
PENDING_VERIFICATION ──admin requests changes──> CHANGES_REQUESTED
CHANGES_REQUESTED ──resubmit──> PENDING_VERIFICATION
REJECTED ──resubmit──> PENDING_VERIFICATION
VERIFIED ──admin suspends──> SUSPENDED
SUSPENDED ──admin reinstates──> VERIFIED
```
Only `VERIFIED` organisations may publish opportunities or send invitations
from the reverse marketplace.

### Opportunity moderation status (`opportunity.moderation_status`)
Values: `DRAFT`, `PENDING_APPROVAL`, `CHANGES_REQUESTED`, `APPROVED`,
`REJECTED`, `SUSPENDED`, `ARCHIVED`, `NEEDS_RECONFIRMATION`.

```
DRAFT ──submit──> PENDING_APPROVAL
PENDING_APPROVAL ──admin approves──> APPROVED
PENDING_APPROVAL ──admin rejects──> REJECTED
PENDING_APPROVAL ──admin requests changes──> CHANGES_REQUESTED
CHANGES_REQUESTED ──resubmit──> PENDING_APPROVAL
REJECTED ──resubmit──> PENDING_APPROVAL
APPROVED ──stale (freshness job)──> NEEDS_RECONFIRMATION
NEEDS_RECONFIRMATION ──organisation reconfirms──> APPROVED
APPROVED ──admin suspends──> SUSPENDED
SUSPENDED ──admin reinstates──> APPROVED
APPROVED ──organisation archives──> ARCHIVED
```
Only `APPROVED` opportunities (and not currently stale) are publicly
searchable; `NEEDS_RECONFIRMATION` deliberately removes a listing from search
without discarding it, since the organisation may simply not have responded to
a reminder yet rather than having actually stopped running the activity.

### Availability post status (`availability_post.status`)
Values: `DRAFT`, `PENDING_APPROVAL`, `CHANGES_REQUESTED`, `APPROVED`,
`REJECTED`, `EXPIRED`, `SUSPENDED`, `ARCHIVED`.

```
DRAFT ──submit──> PENDING_APPROVAL
PENDING_APPROVAL ──admin approves──> APPROVED
PENDING_APPROVAL ──admin rejects──> REJECTED
PENDING_APPROVAL ──admin requests changes──> CHANGES_REQUESTED
CHANGES_REQUESTED ──resubmit──> PENDING_APPROVAL
REJECTED ──resubmit──> PENDING_APPROVAL
APPROVED ──past expires_at (scheduled job)──> EXPIRED
APPROVED ──admin suspends──> SUSPENDED
APPROVED ──creator archives──> ARCHIVED
```

### Booking status (`booking.status`)
Values: `REQUESTED`, `ACCEPTED`, `DECLINED`, `WITHDRAWN`, `CANCELLED`,
`COMPLETED`, `NO_SHOW`.

```
REQUESTED ──organisation accepts──> ACCEPTED
REQUESTED ──organisation declines──> DECLINED
REQUESTED ──volunteer withdraws──> WITHDRAWN
ACCEPTED ──volunteer withdraws──> WITHDRAWN
ACCEPTED ──organisation cancels──> CANCELLED
ACCEPTED ──slot date passes, attended──> COMPLETED
ACCEPTED ──slot date passes, did not attend──> NO_SHOW
```
Only `ACCEPTED` bookings count against `opportunity_slot.capacity`; only
`COMPLETED` bookings are eligible for a `review`.

### Invitation status (`invitation.status`)
Values: `PENDING`, `ACCEPTED`, `DECLINED`, `WITHDRAWN`, `EXPIRED`.

```
PENDING ──recipient accepts──> ACCEPTED   (creates the linked booking)
PENDING ──recipient declines──> DECLINED
PENDING ──organisation withdraws──> WITHDRAWN
PENDING ──past expires_at (scheduled job)──> EXPIRED
```
`ACCEPTED`, `DECLINED`, `WITHDRAWN` and `EXPIRED` are all terminal — a new
invitation is sent rather than reopening an old one.
