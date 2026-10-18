-- Full-text search support for opportunity discovery.
--
-- opportunity.search_text is maintained by the application whenever an
-- opportunity is saved. It concatenates the title, summary, description,
-- organisation name and the activity/cause labels so a single tsvector index
-- covers the free-text query described in the product specification.
--
-- The two-argument form of to_tsvector with a constant configuration is
-- IMMUTABLE, so it can be used directly in an expression index.

CREATE INDEX ix_opportunity_search_text
    ON opportunity USING gin (to_tsvector('english', coalesce(search_text, '')));

-- Trigram-free prefix support for the organisation name lookup used by the
-- admin organisation search and the public organisation directory.
CREATE INDEX ix_organisation_name_lower ON organisation (lower(name));

-- Public search always filters on moderation status first, then joins slots by
-- date. This composite supports that access path.
CREATE INDEX ix_opportunity_public_search
    ON opportunity (moderation_status, remote, corporate_friendly, cost_type);

-- Booking capacity is recomputed from accepted bookings per slot; this partial
-- index keeps that aggregate cheap.
CREATE INDEX ix_booking_accepted_by_slot ON booking (slot_id) WHERE status = 'ACCEPTED';

-- Notification badge query: unread notifications for one user.
CREATE INDEX ix_notification_unread ON notification (user_id) WHERE read_at IS NULL;
