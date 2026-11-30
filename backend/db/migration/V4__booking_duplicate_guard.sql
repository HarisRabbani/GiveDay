-- A volunteer may hold at most one live booking per date.
--
-- BookingService.request() already checked this, but with an unlocked SELECT followed by an
-- INSERT: two concurrent requests from the same volunteer for the same slot could both pass
-- the check and both insert. The result was one person holding two live bookings on one
-- date, consuming twice their share of a slot other volunteers were waiting for. A
-- double-clicked button or a client retry after a timeout is enough to trigger it.
--
-- The check stays in the service for a clear error message; this index is what actually
-- makes the rule true. It is partial because only REQUESTED and ACCEPTED are live claims —
-- a volunteer who withdrew or was declined must be free to ask again, and those rows stay
-- for the audit trail.
CREATE UNIQUE INDEX ux_booking_live_per_volunteer_slot
    ON booking (slot_id, organiser_user_id)
    WHERE status IN ('REQUESTED', 'ACCEPTED');
