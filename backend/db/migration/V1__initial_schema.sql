-- GiveDay initial schema.
-- Conventions: UUID primary keys, snake_case names, timestamptz (UTC) timestamps,
-- explicit foreign keys, and database constraints for the invariants that matter.

-- ---------------------------------------------------------------------------
-- Reference data tables (populated by V2__reference_data.sql)
-- ---------------------------------------------------------------------------

CREATE TABLE activity_type (
    id          uuid PRIMARY KEY,
    code        varchar(64)  NOT NULL UNIQUE,
    label       varchar(128) NOT NULL,
    description varchar(512),
    sort_order  integer      NOT NULL DEFAULT 0,
    active      boolean      NOT NULL DEFAULT true
);

CREATE TABLE cause_type (
    id          uuid PRIMARY KEY,
    code        varchar(64)  NOT NULL UNIQUE,
    label       varchar(128) NOT NULL,
    description varchar(512),
    sort_order  integer      NOT NULL DEFAULT 0,
    active      boolean      NOT NULL DEFAULT true
);

CREATE TABLE physical_level (
    code        varchar(32)  PRIMARY KEY,
    label       varchar(128) NOT NULL,
    description varchar(512),
    sort_order  integer      NOT NULL DEFAULT 0
);

CREATE TABLE report_reason (
    code        varchar(64)  PRIMARY KEY,
    label       varchar(128) NOT NULL,
    description varchar(512),
    sort_order  integer      NOT NULL DEFAULT 0,
    active      boolean      NOT NULL DEFAULT true
);

-- ---------------------------------------------------------------------------
-- Users and identity
-- ---------------------------------------------------------------------------

CREATE TABLE app_user (
    id                uuid PRIMARY KEY,
    email             varchar(320) NOT NULL,
    password_hash     varchar(255) NOT NULL,
    display_name      varchar(120) NOT NULL,
    telephone         varchar(40),
    email_verified    boolean      NOT NULL DEFAULT false,
    status            varchar(32)  NOT NULL DEFAULT 'ACTIVE',
    last_login_at     timestamptz,
    anonymised_at     timestamptz,
    created_at        timestamptz  NOT NULL DEFAULT now(),
    updated_at        timestamptz  NOT NULL DEFAULT now(),
    created_by        uuid,
    version           bigint       NOT NULL DEFAULT 0,
    CONSTRAINT app_user_status_chk CHECK (status IN ('ACTIVE', 'SUSPENDED', 'DISABLED'))
);
-- Emails are compared case-insensitively; the unique index enforces that.
CREATE UNIQUE INDEX ux_app_user_email_lower ON app_user (lower(email));
CREATE INDEX ix_app_user_status ON app_user (status);
CREATE INDEX ix_app_user_created_at ON app_user (created_at DESC);

CREATE TABLE user_platform_role (
    user_id uuid        NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    role    varchar(48) NOT NULL,
    PRIMARY KEY (user_id, role),
    CONSTRAINT user_platform_role_chk CHECK (role IN ('VOLUNTEER', 'ORGANISATION', 'PLATFORM_ADMIN'))
);

CREATE TABLE user_notification_preference (
    user_id              uuid PRIMARY KEY REFERENCES app_user (id) ON DELETE CASCADE,
    email_enabled        boolean NOT NULL DEFAULT true,
    email_bookings       boolean NOT NULL DEFAULT true,
    email_messages       boolean NOT NULL DEFAULT true,
    email_invitations    boolean NOT NULL DEFAULT true,
    email_saved_searches boolean NOT NULL DEFAULT true,
    email_reminders      boolean NOT NULL DEFAULT true,
    email_moderation     boolean NOT NULL DEFAULT true,
    email_reviews        boolean NOT NULL DEFAULT true,
    updated_at           timestamptz NOT NULL DEFAULT now(),
    version              bigint      NOT NULL DEFAULT 0
);

-- Verification / reset tokens are stored as hashes so a database leak does not
-- hand out working tokens.
CREATE TABLE email_verification_token (
    id         uuid PRIMARY KEY,
    user_id    uuid         NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    token_hash varchar(128) NOT NULL UNIQUE,
    expires_at timestamptz  NOT NULL,
    used_at    timestamptz,
    created_at timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX ix_email_verification_token_user ON email_verification_token (user_id);

CREATE TABLE password_reset_token (
    id         uuid PRIMARY KEY,
    user_id    uuid         NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    token_hash varchar(128) NOT NULL UNIQUE,
    expires_at timestamptz  NOT NULL,
    used_at    timestamptz,
    created_at timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX ix_password_reset_token_user ON password_reset_token (user_id);

-- ---------------------------------------------------------------------------
-- Media (declared early: organisations and opportunities reference it)
-- ---------------------------------------------------------------------------

CREATE TABLE media_asset (
    id                uuid PRIMARY KEY,
    storage_key       varchar(255) NOT NULL UNIQUE,
    original_filename varchar(255),
    content_type      varchar(100) NOT NULL,
    size_bytes        bigint       NOT NULL,
    width             integer,
    height            integer,
    moderation_status varchar(32)  NOT NULL DEFAULT 'PENDING_APPROVAL',
    moderation_reason varchar(1000),
    uploaded_by       uuid REFERENCES app_user (id) ON DELETE SET NULL,
    created_at        timestamptz  NOT NULL DEFAULT now(),
    updated_at        timestamptz  NOT NULL DEFAULT now(),
    version           bigint       NOT NULL DEFAULT 0,
    CONSTRAINT media_asset_status_chk CHECK (moderation_status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED')),
    CONSTRAINT media_asset_size_chk CHECK (size_bytes > 0)
);
CREATE INDEX ix_media_asset_moderation ON media_asset (moderation_status, created_at DESC);

-- ---------------------------------------------------------------------------
-- Organisations
-- ---------------------------------------------------------------------------

CREATE TABLE organisation (
    id                        uuid PRIMARY KEY,
    name                      varchar(200) NOT NULL,
    slug                      varchar(220) NOT NULL UNIQUE,
    description               text,
    website                   varchar(500),
    organisation_type         varchar(48)  NOT NULL DEFAULT 'CHARITY',
    charity_number            varchar(64),
    logo_media_id             uuid REFERENCES media_asset (id) ON DELETE SET NULL,
    public_email              varchar(320),
    public_telephone          varchar(40),
    show_public_email         boolean      NOT NULL DEFAULT false,
    show_public_telephone     boolean      NOT NULL DEFAULT false,
    address_line1             varchar(200),
    address_line2             varchar(200),
    city                      varchar(120),
    postcode                  varchar(16),
    latitude                  numeric(9, 6),
    longitude                 numeric(9, 6),
    status                    varchar(32)  NOT NULL DEFAULT 'DRAFT',
    verification_notes        varchar(2000),
    verification_submitted_at timestamptz,
    verified_at               timestamptz,
    rejected_at               timestamptz,
    last_confirmed_at         timestamptz,
    rating_average            numeric(3, 2),
    rating_count              integer      NOT NULL DEFAULT 0,
    created_at                timestamptz  NOT NULL DEFAULT now(),
    updated_at                timestamptz  NOT NULL DEFAULT now(),
    created_by                uuid REFERENCES app_user (id) ON DELETE SET NULL,
    version                   bigint       NOT NULL DEFAULT 0,
    CONSTRAINT organisation_status_chk CHECK (status IN
        ('DRAFT', 'PENDING_VERIFICATION', 'CHANGES_REQUESTED', 'VERIFIED', 'REJECTED', 'SUSPENDED')),
    CONSTRAINT organisation_type_chk CHECK (organisation_type IN
        ('CHARITY', 'COMMUNITY_GROUP', 'SOCIAL_ENTERPRISE', 'CIC', 'PUBLIC_SECTOR', 'OTHER')),
    CONSTRAINT organisation_lat_chk CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
    CONSTRAINT organisation_lon_chk CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180))
);
CREATE INDEX ix_organisation_status ON organisation (status);
CREATE INDEX ix_organisation_location ON organisation (latitude, longitude);
CREATE INDEX ix_organisation_submitted ON organisation (verification_submitted_at DESC);

CREATE TABLE organisation_member (
    id              uuid PRIMARY KEY,
    organisation_id uuid        NOT NULL REFERENCES organisation (id) ON DELETE CASCADE,
    user_id         uuid        NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    org_role        varchar(32) NOT NULL DEFAULT 'MEMBER',
    status          varchar(32) NOT NULL DEFAULT 'ACTIVE',
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    version         bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ux_organisation_member UNIQUE (organisation_id, user_id),
    CONSTRAINT organisation_member_role_chk CHECK (org_role IN ('ADMIN', 'MEMBER')),
    CONSTRAINT organisation_member_status_chk CHECK (status IN ('ACTIVE', 'INVITED', 'SUSPENDED', 'REMOVED'))
);
CREATE INDEX ix_organisation_member_user ON organisation_member (user_id);
CREATE INDEX ix_organisation_member_org ON organisation_member (organisation_id);

CREATE TABLE organisation_image (
    id              uuid PRIMARY KEY,
    organisation_id uuid    NOT NULL REFERENCES organisation (id) ON DELETE CASCADE,
    media_id        uuid    NOT NULL REFERENCES media_asset (id) ON DELETE CASCADE,
    caption         varchar(255),
    sort_order      integer NOT NULL DEFAULT 0,
    created_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ux_organisation_image UNIQUE (organisation_id, media_id)
);

-- ---------------------------------------------------------------------------
-- Volunteer profiles
-- ---------------------------------------------------------------------------

CREATE TABLE volunteer_profile (
    user_id                     uuid PRIMARY KEY REFERENCES app_user (id) ON DELETE CASCADE,
    home_town                   varchar(120),
    postcode_area               varchar(12),
    latitude                    numeric(9, 6),
    longitude                   numeric(9, 6),
    travel_radius_km            integer      NOT NULL DEFAULT 25,
    bio                         varchar(2000),
    skills                      varchar(1000),
    accessibility_notes         varchar(1000),
    discoverable                boolean      NOT NULL DEFAULT false,
    share_contact_with_verified boolean      NOT NULL DEFAULT false,
    participate_in_reputation   boolean      NOT NULL DEFAULT true,
    created_at                  timestamptz  NOT NULL DEFAULT now(),
    updated_at                  timestamptz  NOT NULL DEFAULT now(),
    version                     bigint       NOT NULL DEFAULT 0,
    CONSTRAINT volunteer_profile_radius_chk CHECK (travel_radius_km > 0 AND travel_radius_km <= 500)
);
CREATE INDEX ix_volunteer_profile_discoverable ON volunteer_profile (discoverable);

CREATE TABLE volunteer_profile_activity_type (
    user_id          uuid NOT NULL REFERENCES volunteer_profile (user_id) ON DELETE CASCADE,
    activity_type_id uuid NOT NULL REFERENCES activity_type (id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, activity_type_id)
);

CREATE TABLE volunteer_profile_cause_type (
    user_id       uuid NOT NULL REFERENCES volunteer_profile (user_id) ON DELETE CASCADE,
    cause_type_id uuid NOT NULL REFERENCES cause_type (id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, cause_type_id)
);

-- ---------------------------------------------------------------------------
-- Opportunities
-- ---------------------------------------------------------------------------

CREATE TABLE opportunity (
    id                             uuid PRIMARY KEY,
    organisation_id                uuid         NOT NULL REFERENCES organisation (id) ON DELETE CASCADE,
    title                          varchar(200) NOT NULL,
    summary                        varchar(500) NOT NULL,
    description                    text         NOT NULL,
    what_you_will_do               text,
    impact_description             text,
    corporate_friendly             boolean      NOT NULL DEFAULT false,
    schedule_type                  varchar(32)  NOT NULL DEFAULT 'ONE_OFF',
    environment                    varchar(32)  NOT NULL DEFAULT 'OUTDOOR',
    physical_level_code            varchar(32)  NOT NULL REFERENCES physical_level (code),
    minimum_age                    integer      NOT NULL DEFAULT 18,
    under18_with_adult             boolean      NOT NULL DEFAULT false,
    dbs_required                   boolean      NOT NULL DEFAULT false,
    training_required              boolean      NOT NULL DEFAULT false,
    training_details               varchar(1000),
    equipment_provided             varchar(1000),
    what_to_bring                  varchar(1000),
    what_we_provide                varchar(1000),
    refreshments_info              varchar(1000),
    toilets_info                   varchar(500),
    accessibility_info             varchar(1000),
    wheelchair_accessible          boolean      NOT NULL DEFAULT false,
    parking_info                   varchar(500),
    parking_available              boolean      NOT NULL DEFAULT false,
    public_transport_info          varchar(500),
    public_transport_nearby        boolean      NOT NULL DEFAULT false,
    weather_dependent              boolean      NOT NULL DEFAULT false,
    expenses_info                  varchar(1000),
    expenses_covered               boolean      NOT NULL DEFAULT false,
    cost_type                      varchar(32)  NOT NULL DEFAULT 'FREE',
    cost_amount                    numeric(10, 2),
    cost_description               varchar(500),
    min_group_size                 integer      NOT NULL DEFAULT 1,
    max_group_size                 integer      NOT NULL DEFAULT 10,
    min_notice_days                integer      NOT NULL DEFAULT 1,
    contact_via_platform           boolean      NOT NULL DEFAULT true,
    venue_name                     varchar(200),
    address_line1                  varchar(200),
    address_line2                  varchar(200),
    city                           varchar(120),
    postcode                       varchar(16),
    latitude                       numeric(9, 6),
    longitude                      numeric(9, 6),
    remote                         boolean      NOT NULL DEFAULT false,
    moderation_status              varchar(32)  NOT NULL DEFAULT 'DRAFT',
    moderation_reason              varchar(2000),
    last_availability_confirmed_at timestamptz,
    submitted_at                   timestamptz,
    published_at                   timestamptz,
    archived_at                    timestamptz,
    rating_average                 numeric(3, 2),
    rating_count                   integer      NOT NULL DEFAULT 0,
    search_text                    text,
    created_at                     timestamptz  NOT NULL DEFAULT now(),
    updated_at                     timestamptz  NOT NULL DEFAULT now(),
    created_by                     uuid REFERENCES app_user (id) ON DELETE SET NULL,
    version                        bigint       NOT NULL DEFAULT 0,
    CONSTRAINT opportunity_moderation_chk CHECK (moderation_status IN
        ('DRAFT', 'PENDING_APPROVAL', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED',
         'SUSPENDED', 'ARCHIVED', 'NEEDS_RECONFIRMATION')),
    CONSTRAINT opportunity_schedule_chk CHECK (schedule_type IN ('ONE_OFF', 'RECURRING')),
    CONSTRAINT opportunity_environment_chk CHECK (environment IN ('INDOOR', 'OUTDOOR', 'MIXED', 'REMOTE')),
    CONSTRAINT opportunity_cost_type_chk CHECK (cost_type IN
        ('FREE', 'OPTIONAL_DONATION', 'PER_PERSON', 'PER_GROUP', 'OTHER')),
    CONSTRAINT opportunity_group_size_chk CHECK (min_group_size >= 1 AND max_group_size >= min_group_size),
    CONSTRAINT opportunity_min_age_chk CHECK (minimum_age >= 0 AND minimum_age <= 120),
    CONSTRAINT opportunity_notice_chk CHECK (min_notice_days >= 0),
    CONSTRAINT opportunity_cost_amount_chk CHECK (cost_amount IS NULL OR cost_amount >= 0),
    CONSTRAINT opportunity_lat_chk CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
    CONSTRAINT opportunity_lon_chk CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180)),
    -- A non-remote opportunity must be locatable, otherwise distance search cannot place it.
    CONSTRAINT opportunity_location_chk CHECK (remote OR (latitude IS NOT NULL AND longitude IS NOT NULL))
);
CREATE INDEX ix_opportunity_status ON opportunity (moderation_status);
CREATE INDEX ix_opportunity_org ON opportunity (organisation_id);
CREATE INDEX ix_opportunity_location ON opportunity (latitude, longitude);
CREATE INDEX ix_opportunity_published ON opportunity (published_at DESC);
CREATE INDEX ix_opportunity_freshness ON opportunity (last_availability_confirmed_at)
    WHERE moderation_status = 'APPROVED';
CREATE INDEX ix_opportunity_corporate ON opportunity (corporate_friendly);

CREATE TABLE opportunity_activity_type (
    opportunity_id   uuid NOT NULL REFERENCES opportunity (id) ON DELETE CASCADE,
    activity_type_id uuid NOT NULL REFERENCES activity_type (id) ON DELETE CASCADE,
    PRIMARY KEY (opportunity_id, activity_type_id)
);
CREATE INDEX ix_opportunity_activity_type_activity ON opportunity_activity_type (activity_type_id);

CREATE TABLE opportunity_cause_type (
    opportunity_id uuid NOT NULL REFERENCES opportunity (id) ON DELETE CASCADE,
    cause_type_id  uuid NOT NULL REFERENCES cause_type (id) ON DELETE CASCADE,
    PRIMARY KEY (opportunity_id, cause_type_id)
);
CREATE INDEX ix_opportunity_cause_type_cause ON opportunity_cause_type (cause_type_id);

CREATE TABLE opportunity_skill (
    id             uuid PRIMARY KEY,
    opportunity_id uuid         NOT NULL REFERENCES opportunity (id) ON DELETE CASCADE,
    skill          varchar(120) NOT NULL,
    required       boolean      NOT NULL DEFAULT true,
    CONSTRAINT ux_opportunity_skill UNIQUE (opportunity_id, skill)
);
CREATE INDEX ix_opportunity_skill_opportunity ON opportunity_skill (opportunity_id);

CREATE TABLE opportunity_image (
    id             uuid PRIMARY KEY,
    opportunity_id uuid    NOT NULL REFERENCES opportunity (id) ON DELETE CASCADE,
    media_id       uuid    NOT NULL REFERENCES media_asset (id) ON DELETE CASCADE,
    caption        varchar(255),
    sort_order     integer NOT NULL DEFAULT 0,
    primary_image  boolean NOT NULL DEFAULT false,
    created_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ux_opportunity_image UNIQUE (opportunity_id, media_id)
);
CREATE INDEX ix_opportunity_image_opportunity ON opportunity_image (opportunity_id);

CREATE TABLE opportunity_slot (
    id               uuid PRIMARY KEY,
    opportunity_id   uuid    NOT NULL REFERENCES opportunity (id) ON DELETE CASCADE,
    slot_date        date    NOT NULL,
    start_time       time    NOT NULL,
    end_time         time    NOT NULL,
    capacity         integer NOT NULL,
    min_attendance   integer,
    status           varchar(32) NOT NULL DEFAULT 'OPEN',
    waitlist_enabled boolean NOT NULL DEFAULT true,
    notes            varchar(1000),
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    version          bigint      NOT NULL DEFAULT 0,
    CONSTRAINT opportunity_slot_status_chk CHECK (status IN ('OPEN', 'CLOSED', 'CANCELLED')),
    CONSTRAINT opportunity_slot_time_chk CHECK (end_time > start_time),
    CONSTRAINT opportunity_slot_capacity_chk CHECK (capacity > 0),
    CONSTRAINT opportunity_slot_min_attendance_chk CHECK (min_attendance IS NULL OR
        (min_attendance > 0 AND min_attendance <= capacity)),
    CONSTRAINT ux_opportunity_slot UNIQUE (opportunity_id, slot_date, start_time, end_time)
);
CREATE INDEX ix_opportunity_slot_date ON opportunity_slot (slot_date);
CREATE INDEX ix_opportunity_slot_opportunity ON opportunity_slot (opportunity_id, slot_date);
CREATE INDEX ix_opportunity_slot_open ON opportunity_slot (slot_date, status) WHERE status = 'OPEN';

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------

CREATE TABLE booking (
    id                    uuid PRIMARY KEY,
    reference             varchar(24)  NOT NULL UNIQUE,
    opportunity_id        uuid         NOT NULL REFERENCES opportunity (id) ON DELETE CASCADE,
    slot_id               uuid         NOT NULL REFERENCES opportunity_slot (id) ON DELETE CASCADE,
    organiser_user_id     uuid         NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    party_size            integer      NOT NULL,
    company_name          varchar(200),
    team_name             varchar(200),
    volunteer_message     varchar(2000),
    organisation_response varchar(2000),
    status                varchar(32)  NOT NULL DEFAULT 'REQUESTED',
    cancellation_reason   varchar(1000),
    requested_at          timestamptz  NOT NULL DEFAULT now(),
    accepted_at           timestamptz,
    declined_at           timestamptz,
    withdrawn_at          timestamptz,
    cancelled_at          timestamptz,
    completed_at          timestamptz,
    created_at            timestamptz  NOT NULL DEFAULT now(),
    updated_at            timestamptz  NOT NULL DEFAULT now(),
    created_by            uuid,
    version               bigint       NOT NULL DEFAULT 0,
    CONSTRAINT booking_status_chk CHECK (status IN
        ('REQUESTED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'CANCELLED', 'COMPLETED', 'NO_SHOW')),
    CONSTRAINT booking_party_size_chk CHECK (party_size > 0)
);
CREATE INDEX ix_booking_slot ON booking (slot_id);
CREATE INDEX ix_booking_slot_status ON booking (slot_id, status);
CREATE INDEX ix_booking_organiser ON booking (organiser_user_id, status);
CREATE INDEX ix_booking_opportunity ON booking (opportunity_id, status);
CREATE INDEX ix_booking_status ON booking (status);

CREATE TABLE waitlist_entry (
    id          uuid PRIMARY KEY,
    slot_id     uuid    NOT NULL REFERENCES opportunity_slot (id) ON DELETE CASCADE,
    user_id     uuid    NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    party_size  integer NOT NULL DEFAULT 1,
    status      varchar(32) NOT NULL DEFAULT 'WAITING',
    notified_at timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now(),
    version     bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ux_waitlist_entry UNIQUE (slot_id, user_id),
    CONSTRAINT waitlist_entry_status_chk CHECK (status IN ('WAITING', 'INVITED', 'CONVERTED', 'CANCELLED')),
    CONSTRAINT waitlist_entry_party_chk CHECK (party_size > 0)
);
CREATE INDEX ix_waitlist_entry_user ON waitlist_entry (user_id);

CREATE TABLE booking_reminder (
    id            uuid PRIMARY KEY,
    booking_id    uuid        NOT NULL REFERENCES booking (id) ON DELETE CASCADE,
    reminder_kind varchar(32) NOT NULL,
    sent_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ux_booking_reminder UNIQUE (booking_id, reminder_kind)
);

-- ---------------------------------------------------------------------------
-- Volunteer availability posts (the reverse marketplace)
-- ---------------------------------------------------------------------------

CREATE TABLE availability_post (
    id                   uuid PRIMARY KEY,
    creator_user_id      uuid         NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    post_type            varchar(32)  NOT NULL DEFAULT 'INDIVIDUAL',
    company_name         varchar(200),
    team_name            varchar(200),
    volunteer_count      integer      NOT NULL DEFAULT 1,
    location_label       varchar(120) NOT NULL,
    postcode_area        varchar(12),
    latitude             numeric(9, 6),
    longitude            numeric(9, 6),
    travel_radius_km     integer      NOT NULL DEFAULT 25,
    available_from       date         NOT NULL,
    available_to         date         NOT NULL,
    earliest_start_time  time,
    latest_finish_time   time,
    transport_notes      varchar(1000),
    budget_preference    varchar(32)  NOT NULL DEFAULT 'ANY',
    environment_preference varchar(32) NOT NULL DEFAULT 'ANY',
    physical_preference  varchar(32)  NOT NULL DEFAULT 'ANY',
    introduction         varchar(2000),
    contact_preference   varchar(32)  NOT NULL DEFAULT 'PLATFORM',
    expires_at           date         NOT NULL,
    status               varchar(32)  NOT NULL DEFAULT 'DRAFT',
    moderation_reason    varchar(2000),
    submitted_at         timestamptz,
    approved_at          timestamptz,
    created_at           timestamptz  NOT NULL DEFAULT now(),
    updated_at           timestamptz  NOT NULL DEFAULT now(),
    version              bigint       NOT NULL DEFAULT 0,
    CONSTRAINT availability_post_type_chk CHECK (post_type IN ('INDIVIDUAL', 'TEAM')),
    CONSTRAINT availability_post_status_chk CHECK (status IN
        ('DRAFT', 'PENDING_APPROVAL', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED',
         'EXPIRED', 'SUSPENDED', 'ARCHIVED')),
    CONSTRAINT availability_post_budget_chk CHECK (budget_preference IN ('ANY', 'FREE_ONLY', 'WILLING_TO_PAY')),
    CONSTRAINT availability_post_env_chk CHECK (environment_preference IN ('ANY', 'INDOOR', 'OUTDOOR', 'MIXED', 'REMOTE')),
    CONSTRAINT availability_post_physical_chk CHECK (physical_preference IN ('ANY', 'LIGHT', 'MODERATE', 'DEMANDING')),
    CONSTRAINT availability_post_contact_chk CHECK (contact_preference IN ('PLATFORM', 'PLATFORM_THEN_EMAIL')),
    CONSTRAINT availability_post_count_chk CHECK (volunteer_count > 0),
    CONSTRAINT availability_post_dates_chk CHECK (available_to >= available_from),
    CONSTRAINT availability_post_time_chk CHECK (earliest_start_time IS NULL OR latest_finish_time IS NULL
        OR latest_finish_time > earliest_start_time),
    CONSTRAINT availability_post_radius_chk CHECK (travel_radius_km > 0 AND travel_radius_km <= 500)
);
CREATE INDEX ix_availability_post_status ON availability_post (status);
CREATE INDEX ix_availability_post_dates ON availability_post (available_from, available_to);
CREATE INDEX ix_availability_post_creator ON availability_post (creator_user_id);
CREATE INDEX ix_availability_post_location ON availability_post (latitude, longitude);
CREATE INDEX ix_availability_post_expiry ON availability_post (expires_at) WHERE status = 'APPROVED';

CREATE TABLE availability_post_weekday (
    availability_post_id uuid    NOT NULL REFERENCES availability_post (id) ON DELETE CASCADE,
    weekday              integer NOT NULL,
    PRIMARY KEY (availability_post_id, weekday),
    CONSTRAINT availability_post_weekday_chk CHECK (weekday BETWEEN 1 AND 7)
);

CREATE TABLE availability_post_activity_type (
    availability_post_id uuid NOT NULL REFERENCES availability_post (id) ON DELETE CASCADE,
    activity_type_id     uuid NOT NULL REFERENCES activity_type (id) ON DELETE CASCADE,
    PRIMARY KEY (availability_post_id, activity_type_id)
);
CREATE INDEX ix_availability_post_activity ON availability_post_activity_type (activity_type_id);

CREATE TABLE availability_post_cause_type (
    availability_post_id uuid NOT NULL REFERENCES availability_post (id) ON DELETE CASCADE,
    cause_type_id        uuid NOT NULL REFERENCES cause_type (id) ON DELETE CASCADE,
    PRIMARY KEY (availability_post_id, cause_type_id)
);
CREATE INDEX ix_availability_post_cause ON availability_post_cause_type (cause_type_id);

CREATE TABLE availability_post_skill (
    id                   uuid PRIMARY KEY,
    availability_post_id uuid         NOT NULL REFERENCES availability_post (id) ON DELETE CASCADE,
    skill                varchar(120) NOT NULL,
    CONSTRAINT ux_availability_post_skill UNIQUE (availability_post_id, skill)
);

-- ---------------------------------------------------------------------------
-- Messaging (declared before invitations, which link to a conversation)
-- ---------------------------------------------------------------------------

CREATE TABLE conversation (
    id                   uuid PRIMARY KEY,
    subject              varchar(255),
    organisation_id      uuid REFERENCES organisation (id) ON DELETE SET NULL,
    opportunity_id       uuid REFERENCES opportunity (id) ON DELETE SET NULL,
    booking_id           uuid REFERENCES booking (id) ON DELETE SET NULL,
    availability_post_id uuid REFERENCES availability_post (id) ON DELETE SET NULL,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    last_message_at      timestamptz,
    version              bigint      NOT NULL DEFAULT 0
);
CREATE INDEX ix_conversation_last_message ON conversation (last_message_at DESC);
CREATE INDEX ix_conversation_booking ON conversation (booking_id);

CREATE TABLE conversation_participant (
    id              uuid PRIMARY KEY,
    conversation_id uuid        NOT NULL REFERENCES conversation (id) ON DELETE CASCADE,
    user_id         uuid        NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    organisation_id uuid REFERENCES organisation (id) ON DELETE SET NULL,
    joined_at       timestamptz NOT NULL DEFAULT now(),
    last_read_at    timestamptz,
    CONSTRAINT ux_conversation_participant UNIQUE (conversation_id, user_id)
);
CREATE INDEX ix_conversation_participant_user ON conversation_participant (user_id);

CREATE TABLE message (
    id              uuid PRIMARY KEY,
    conversation_id uuid        NOT NULL REFERENCES conversation (id) ON DELETE CASCADE,
    sender_user_id  uuid        NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    body            text        NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    deleted_at      timestamptz
);
CREATE INDEX ix_message_conversation ON message (conversation_id, created_at DESC);

CREATE TABLE user_block (
    id                uuid PRIMARY KEY,
    blocker_user_id   uuid        NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    blocked_user_id   uuid        NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    created_at        timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ux_user_block UNIQUE (blocker_user_id, blocked_user_id),
    CONSTRAINT user_block_self_chk CHECK (blocker_user_id <> blocked_user_id)
);

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------

CREATE TABLE invitation (
    id                   uuid PRIMARY KEY,
    organisation_id      uuid        NOT NULL REFERENCES organisation (id) ON DELETE CASCADE,
    opportunity_id       uuid        NOT NULL REFERENCES opportunity (id) ON DELETE CASCADE,
    slot_id              uuid REFERENCES opportunity_slot (id) ON DELETE SET NULL,
    availability_post_id uuid        NOT NULL REFERENCES availability_post (id) ON DELETE CASCADE,
    invited_by_user_id   uuid        NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    recipient_user_id    uuid        NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    conversation_id      uuid REFERENCES conversation (id) ON DELETE SET NULL,
    booking_id           uuid REFERENCES booking (id) ON DELETE SET NULL,
    message              varchar(2000),
    status               varchar(32) NOT NULL DEFAULT 'PENDING',
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    expires_at           timestamptz NOT NULL,
    responded_at         timestamptz,
    version              bigint      NOT NULL DEFAULT 0,
    CONSTRAINT invitation_status_chk CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'EXPIRED'))
);
CREATE INDEX ix_invitation_recipient ON invitation (recipient_user_id, status);
CREATE INDEX ix_invitation_org ON invitation (organisation_id, status);
CREATE INDEX ix_invitation_post ON invitation (availability_post_id);

-- ---------------------------------------------------------------------------
-- Reviews
-- ---------------------------------------------------------------------------

CREATE TABLE review (
    id                   uuid PRIMARY KEY,
    booking_id           uuid        NOT NULL REFERENCES booking (id) ON DELETE CASCADE,
    direction            varchar(32) NOT NULL,
    author_user_id       uuid        NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    organisation_id      uuid        NOT NULL REFERENCES organisation (id) ON DELETE CASCADE,
    opportunity_id       uuid        NOT NULL REFERENCES opportunity (id) ON DELETE CASCADE,
    subject_user_id      uuid REFERENCES app_user (id) ON DELETE SET NULL,
    overall_rating       integer,
    communication_rating integer,
    organisation_rating  integer,
    accuracy_rating      integer,
    reliability_rating   integer,
    preparedness_rating  integer,
    comment              varchar(4000),
    status               varchar(32) NOT NULL DEFAULT 'PUBLISHED',
    moderation_reason    varchar(1000),
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    version              bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ux_review_booking_direction UNIQUE (booking_id, direction),
    CONSTRAINT review_direction_chk CHECK (direction IN ('VOLUNTEER_TO_ORGANISATION', 'ORGANISATION_TO_VOLUNTEER')),
    CONSTRAINT review_status_chk CHECK (status IN ('PUBLISHED', 'SUSPENDED', 'REMOVED')),
    CONSTRAINT review_overall_chk CHECK (overall_rating IS NULL OR overall_rating BETWEEN 1 AND 5),
    CONSTRAINT review_communication_chk CHECK (communication_rating IS NULL OR communication_rating BETWEEN 1 AND 5),
    CONSTRAINT review_organisation_chk CHECK (organisation_rating IS NULL OR organisation_rating BETWEEN 1 AND 5),
    CONSTRAINT review_accuracy_chk CHECK (accuracy_rating IS NULL OR accuracy_rating BETWEEN 1 AND 5),
    CONSTRAINT review_reliability_chk CHECK (reliability_rating IS NULL OR reliability_rating BETWEEN 1 AND 5),
    CONSTRAINT review_preparedness_chk CHECK (preparedness_rating IS NULL OR preparedness_rating BETWEEN 1 AND 5)
);
CREATE INDEX ix_review_organisation ON review (organisation_id, direction, status);
CREATE INDEX ix_review_opportunity ON review (opportunity_id, direction, status);
CREATE INDEX ix_review_subject ON review (subject_user_id, direction, status);
CREATE INDEX ix_review_author ON review (author_user_id);

-- ---------------------------------------------------------------------------
-- Favourites and saved searches
-- ---------------------------------------------------------------------------

CREATE TABLE favourite_opportunity (
    id             uuid PRIMARY KEY,
    user_id        uuid        NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    opportunity_id uuid        NOT NULL REFERENCES opportunity (id) ON DELETE CASCADE,
    created_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ux_favourite_opportunity UNIQUE (user_id, opportunity_id)
);

CREATE TABLE favourite_organisation (
    id              uuid PRIMARY KEY,
    user_id         uuid        NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    organisation_id uuid        NOT NULL REFERENCES organisation (id) ON DELETE CASCADE,
    created_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ux_favourite_organisation UNIQUE (user_id, organisation_id)
);

CREATE TABLE saved_search (
    id                    uuid PRIMARY KEY,
    user_id               uuid         NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    name                  varchar(120) NOT NULL,
    text_query            varchar(255),
    location_label        varchar(120),
    latitude              numeric(9, 6),
    longitude             numeric(9, 6),
    radius_km             integer,
    date_from             date,
    date_to               date,
    time_of_day           varchar(32),
    group_size            integer,
    cost_filter           varchar(32),
    environment           varchar(32),
    physical_level_code   varchar(32) REFERENCES physical_level (code),
    corporate_friendly    boolean,
    wheelchair_accessible boolean,
    dbs_required          boolean,
    remote_only           boolean,
    min_duration_minutes  integer,
    max_duration_minutes  integer,
    alerts_enabled        boolean      NOT NULL DEFAULT false,
    last_notified_at      timestamptz,
    created_at            timestamptz  NOT NULL DEFAULT now(),
    updated_at            timestamptz  NOT NULL DEFAULT now(),
    version               bigint       NOT NULL DEFAULT 0,
    CONSTRAINT saved_search_time_chk CHECK (time_of_day IS NULL OR time_of_day IN
        ('MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY')),
    CONSTRAINT saved_search_cost_chk CHECK (cost_filter IS NULL OR cost_filter IN
        ('FREE', 'OPTIONAL_DONATION', 'PAID')),
    CONSTRAINT saved_search_env_chk CHECK (environment IS NULL OR environment IN
        ('INDOOR', 'OUTDOOR', 'MIXED', 'REMOTE')),
    CONSTRAINT saved_search_group_chk CHECK (group_size IS NULL OR group_size > 0)
);
CREATE INDEX ix_saved_search_user ON saved_search (user_id);
CREATE INDEX ix_saved_search_alerts ON saved_search (alerts_enabled) WHERE alerts_enabled = true;

CREATE TABLE saved_search_activity_type (
    saved_search_id  uuid NOT NULL REFERENCES saved_search (id) ON DELETE CASCADE,
    activity_type_id uuid NOT NULL REFERENCES activity_type (id) ON DELETE CASCADE,
    PRIMARY KEY (saved_search_id, activity_type_id)
);

CREATE TABLE saved_search_cause_type (
    saved_search_id uuid NOT NULL REFERENCES saved_search (id) ON DELETE CASCADE,
    cause_type_id   uuid NOT NULL REFERENCES cause_type (id) ON DELETE CASCADE,
    PRIMARY KEY (saved_search_id, cause_type_id)
);

-- Tracks which opportunities a saved search has already alerted on, so the
-- scheduled job never notifies twice for the same pairing.
CREATE TABLE saved_search_match (
    id              uuid PRIMARY KEY,
    saved_search_id uuid        NOT NULL REFERENCES saved_search (id) ON DELETE CASCADE,
    opportunity_id  uuid        NOT NULL REFERENCES opportunity (id) ON DELETE CASCADE,
    notified_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ux_saved_search_match UNIQUE (saved_search_id, opportunity_id)
);
CREATE INDEX ix_saved_search_match_search ON saved_search_match (saved_search_id);

-- ---------------------------------------------------------------------------
-- Notifications, reports and moderation audit
-- ---------------------------------------------------------------------------

CREATE TABLE notification (
    id          uuid PRIMARY KEY,
    user_id     uuid         NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    type        varchar(64)  NOT NULL,
    title       varchar(255) NOT NULL,
    body        varchar(1000),
    link_url    varchar(500),
    entity_type varchar(64),
    entity_id   uuid,
    read_at     timestamptz,
    created_at  timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX ix_notification_user_read ON notification (user_id, read_at, created_at DESC);

CREATE TABLE content_report (
    id                 uuid PRIMARY KEY,
    reporter_user_id   uuid        NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    entity_type        varchar(64) NOT NULL,
    entity_id          uuid        NOT NULL,
    reason_code        varchar(64) NOT NULL REFERENCES report_reason (code),
    details            varchar(2000),
    status             varchar(32) NOT NULL DEFAULT 'OPEN',
    admin_notes        varchar(2000),
    handled_by_user_id uuid REFERENCES app_user (id) ON DELETE SET NULL,
    handled_at         timestamptz,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    version            bigint      NOT NULL DEFAULT 0,
    CONSTRAINT content_report_status_chk CHECK (status IN ('OPEN', 'INVESTIGATING', 'ACTIONED', 'DISMISSED')),
    CONSTRAINT content_report_entity_chk CHECK (entity_type IN
        ('ORGANISATION', 'OPPORTUNITY', 'AVAILABILITY_POST', 'REVIEW', 'MESSAGE', 'USER'))
);
CREATE INDEX ix_content_report_status ON content_report (status, created_at DESC);
CREATE INDEX ix_content_report_entity ON content_report (entity_type, entity_id);

CREATE TABLE moderation_action (
    id             uuid PRIMARY KEY,
    admin_user_id  uuid        NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    entity_type    varchar(64) NOT NULL,
    entity_id      uuid        NOT NULL,
    action         varchar(32) NOT NULL,
    previous_state varchar(64),
    new_state      varchar(64),
    reason         varchar(2000),
    created_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT moderation_action_chk CHECK (action IN
        ('APPROVE', 'REJECT', 'REQUEST_CHANGES', 'SUSPEND', 'ARCHIVE', 'RESTORE'))
);
CREATE INDEX ix_moderation_action_entity ON moderation_action (entity_type, entity_id, created_at DESC);
CREATE INDEX ix_moderation_action_admin ON moderation_action (admin_user_id, created_at DESC);

CREATE TABLE opportunity_reconfirm_reminder (
    id             uuid PRIMARY KEY,
    opportunity_id uuid        NOT NULL REFERENCES opportunity (id) ON DELETE CASCADE,
    reminder_cycle varchar(64) NOT NULL,
    sent_at        timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ux_opportunity_reconfirm_reminder UNIQUE (opportunity_id, reminder_cycle)
);

-- ---------------------------------------------------------------------------
-- Operational bookkeeping
-- ---------------------------------------------------------------------------

-- Marks a demo seed run as finished. The row is written inside the same
-- transaction as the seed data, so a partial failure leaves no success marker.
CREATE TABLE app_seed_run (
    id           uuid PRIMARY KEY,
    seed_id      varchar(64) NOT NULL UNIQUE,
    seed_version varchar(32) NOT NULL,
    completed_at timestamptz NOT NULL DEFAULT now()
);
