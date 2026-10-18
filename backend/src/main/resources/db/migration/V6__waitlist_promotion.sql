-- Waitlist promotion.
--
-- `waitlist_entry.status` has always allowed INVITED and CONVERTED, but nothing ever set
-- them: cancelling a booking notified everyone still waiting and left them to race for the
-- place. That is not a waiting list, it is a starting pistol — and it scales badly, because
-- every waiting volunteer is told about a place most of them cannot have.
--
-- Promotion offers the freed places to the longest-waiting volunteers in turn. An offer has
-- to expire, or one unresponsive person holds a place indefinitely, so the moment it was
-- made is recorded here and a scheduled job reclaims offers that go unanswered.
ALTER TABLE waitlist_entry ADD COLUMN invited_at timestamptz;

-- The reclaim job looks for invitations made before a cut-off.
CREATE INDEX ix_waitlist_entry_invited ON waitlist_entry (status, invited_at)
    WHERE status = 'INVITED';
