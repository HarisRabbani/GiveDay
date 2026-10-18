package com.giveday.repository;

import com.giveday.domain.BookingReminder;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface BookingReminderRepository extends JpaRepository<BookingReminder, UUID> {

    /** The unique constraint on (booking, kind) is what actually prevents duplicates. */
    boolean existsByBookingIdAndReminderKind(UUID bookingId, String reminderKind);
}
