package com.giveday.dto;

import java.util.UUID;

/**
 * A volunteer as seen by an organisation.
 *
 * <p>Carries a display name only. Email and telephone are never included here — an
 * organisation reaches a volunteer through internal messaging.
 */
public record VolunteerSummaryDto(UUID id, String displayName) {
}
