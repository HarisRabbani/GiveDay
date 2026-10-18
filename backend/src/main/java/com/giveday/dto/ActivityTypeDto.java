package com.giveday.dto;

import java.util.UUID;

/** Public view of {@code activity_type} reference data. */
public record ActivityTypeDto(UUID id, String code, String label, String description) {
}
