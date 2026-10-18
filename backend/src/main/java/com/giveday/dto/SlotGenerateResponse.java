package com.giveday.dto;

import java.util.List;

/**
 * The outcome of expanding a recurrence request. Dates that would have duplicated an
 * existing slot are reported rather than silently dropped.
 */
public record SlotGenerateResponse(
        int created,
        int skipped,
        List<OpportunitySlotResponse> slots) {
}
