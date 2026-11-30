-- Granting or revoking a platform role is a privileged act and belongs on the audit trail
-- beside every other moderation decision. The existing CHECK constraint only allowed the
-- content-moderation verbs, so it is widened rather than dropped: the constraint is what
-- stops an unrecognised action being written, and that protection is worth keeping.
ALTER TABLE moderation_action DROP CONSTRAINT moderation_action_chk;

ALTER TABLE moderation_action ADD CONSTRAINT moderation_action_chk CHECK (action IN
    ('APPROVE', 'REJECT', 'REQUEST_CHANGES', 'SUSPEND', 'ARCHIVE', 'RESTORE',
     'GRANT_ROLE', 'REVOKE_ROLE'));
