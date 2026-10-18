package com.giveday.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Set;

/**
 * A recurrence-style request such as "every Wednesday between 1 March and 30 June,
 * 10:00-15:00, capacity 6".
 *
 * <p>The backend expands this into individual slot rows rather than storing a rule, so
 * that public search can filter on real dates.
 */
public record SlotGenerateRequest(
        @NotNull LocalDate startDate,
        @NotNull LocalDate endDate,
        /** ISO day-of-week values, 1 = Monday through 7 = Sunday. */
        @NotEmpty Set<Integer> weekdays,
        @NotNull LocalTime startTime,
        @NotNull LocalTime endTime,
        @Min(1) int capacity,
        @Min(1) Integer minAttendance,
        boolean waitlistEnabled,
        @Size(max = 1000) String notes) {
}
