package com.giveday.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.time.LocalTime;

/** One bookable date. Cross-field rules are enforced in the service. */
public record SlotCreateRequest(
        @NotNull LocalDate date,
        @NotNull LocalTime startTime,
        @NotNull LocalTime endTime,
        @Min(1) int capacity,
        @Min(1) Integer minAttendance,
        boolean waitlistEnabled,
        @Size(max = 1000) String notes) {
}
