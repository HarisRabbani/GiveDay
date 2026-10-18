package com.giveday.dto;

import java.util.UUID;

/** Public view of {@code cause_type} reference data. */
public record CauseTypeDto(UUID id, String code, String label, String description) {
}
