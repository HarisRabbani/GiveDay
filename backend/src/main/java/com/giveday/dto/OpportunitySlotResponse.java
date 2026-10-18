package com.giveday.dto;

import com.giveday.domain.SlotStatus;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/**
 * One bookable slot.
 *
 * <p>{@code remainingCapacity} is derived from accepted bookings rather than stored, so a
 * caller always sees the live figure.
 */
public record OpportunitySlotResponse(
        UUID id,
        UUID opportunityId,
        LocalDate date,
        LocalTime startTime,
        LocalTime endTime,
        int durationMinutes,
        int capacity,
        int bookedCount,
        int remainingCapacity,
        Integer minAttendance,
        SlotStatus status,
        boolean waitlistEnabled,
        boolean bookable,
        /** Why it is not bookable: PAST, CANCELLED, CLOSED, TOO_SOON or FULL. Null when it is. */
        String notBookableReason,
        String notes) {
}
