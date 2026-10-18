package com.giveday.dto;

import java.util.UUID;

/**
 * A conversation participant as seen by another participant. Carries a display name and,
 * for an organisation member, the organisation they represent — never an email address.
 */
public record ParticipantSummaryDto(UUID id, String displayName, String organisationName) {
}
