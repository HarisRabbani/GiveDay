package com.giveday.service;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.Booking;
import com.giveday.domain.BookingReminder;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.notification.NotificationType;
import com.giveday.repository.BookingReminderRepository;
import com.giveday.repository.BookingRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

/**
 * Reminds volunteers about confirmed bookings before the day arrives.
 *
 * <p>Lead times are configurable ({@code giveday.reminders.days-before}, 7 and 1 by
 * default). A {@code booking_reminder} row records each send, and its unique constraint on
 * (booking, kind) is what makes a duplicate reminder impossible even if the job runs twice
 * in a day.
 */
@Component
public class BookingReminderScheduler {

    private static final Logger log = LoggerFactory.getLogger(BookingReminderScheduler.class);
    private static final ZoneId UK = ZoneId.of("Europe/London");

    private final BookingRepository bookingRepository;
    private final BookingReminderRepository reminderRepository;
    private final NotificationDispatcher notifications;
    private final GiveDayProperties properties;
    private final Clock clock;

    public BookingReminderScheduler(BookingRepository bookingRepository,
                                    BookingReminderRepository reminderRepository,
                                    NotificationDispatcher notifications,
                                    GiveDayProperties properties,
                                    Clock clock) {
        this.bookingRepository = bookingRepository;
        this.reminderRepository = reminderRepository;
        this.notifications = notifications;
        this.properties = properties;
        this.clock = clock;
    }

    @Scheduled(cron = "${giveday.reminders.booking-cron}")
    @Transactional
    public void run() {
        LocalDate today = LocalDate.ofInstant(Instant.now(clock), UK);
        int sent = 0;

        for (Integer daysBefore : properties.reminders().daysBefore()) {
            if (daysBefore == null || daysBefore < 0) {
                continue;
            }
            LocalDate target = today.plusDays(daysBefore);
            String kind = "REMINDER_" + daysBefore + "D";

            for (Booking booking : bookingRepository.findAcceptedOnDate(target)) {
                if (reminderRepository.existsByBookingIdAndReminderKind(booking.getId(), kind)) {
                    continue;
                }

                notifications.dispatch(new NotificationDispatcher.Request(
                        booking.getOrganiser().getId(),
                        NotificationType.BOOKING_REMINDER,
                        daysBefore == 1
                                ? "Your volunteering is tomorrow"
                                : "Your volunteering is in " + daysBefore + " days",
                        booking.getOpportunity().getTitle() + " with "
                                + booking.getOpportunity().getOrganisation().getName()
                                + " on " + booking.getSlot().getSlotDate()
                                + " at " + booking.getSlot().getStartTime()
                                + ". Reference " + booking.getReference() + ".",
                        "/my/bookings",
                        "BOOKING",
                        booking.getId()));

                BookingReminder reminder = new BookingReminder();
                reminder.setBooking(booking);
                reminder.setReminderKind(kind);
                reminder.setSentAt(Instant.now(clock));
                reminderRepository.save(reminder);
                sent++;
            }
        }

        if (sent > 0) {
            log.info("Sent {} booking reminders", sent);
        }
    }
}
