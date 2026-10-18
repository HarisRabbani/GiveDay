package com.giveday.service;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.Booking;
import com.giveday.support.ApiException;
import com.giveday.domain.BookingStatus;
import com.giveday.dto.PageResponse;
import com.giveday.dto.VolunteeringHistoryResponse;
import com.giveday.mapper.BookingMapper;
import com.giveday.repository.BookingRepository;
import com.giveday.support.IcsCalendarWriter;
import com.giveday.support.VolunteeringConfirmationPdfWriter;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

/**
 * Volunteering history and the evidence a volunteer can hand to an employer.
 */
@Service
public class VolunteeringRecordService {

    private final BookingService bookingService;
    private final BookingRepository bookingRepository;
    private final BookingMapper bookingMapper;
    private final IcsCalendarWriter calendarWriter;
    private final VolunteeringConfirmationPdfWriter pdfWriter;
    private final GiveDayProperties properties;
    private final Clock clock;

    public VolunteeringRecordService(BookingService bookingService,
                                     BookingRepository bookingRepository,
                                     BookingMapper bookingMapper,
                                     IcsCalendarWriter calendarWriter,
                                     VolunteeringConfirmationPdfWriter pdfWriter,
                                     GiveDayProperties properties,
                                     Clock clock) {
        this.bookingService = bookingService;
        this.bookingRepository = bookingRepository;
        this.bookingMapper = bookingMapper;
        this.calendarWriter = calendarWriter;
        this.pdfWriter = pdfWriter;
        this.properties = properties;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public PageResponse<VolunteeringHistoryResponse> history(UUID userId, Pageable pageable) {
        return PageResponse.of(bookingRepository.findCompletedForOrganiser(userId, pageable),
                bookingMapper::toHistory);
    }

    /** A file to download, with the name it should be saved under. */
    public record Download(byte[] content, String filename) {
    }

    /**
     * The calendar entry for a booking the caller may see.
     *
     * <p>Takes identifiers rather than an entity, and returns the filename with the bytes,
     * on purpose. The caller used to load the booking in its own transaction and hand the
     * detached result over; every lazy association read below then belonged to a session
     * that had already closed, and the download failed outright. Loading here keeps the
     * whole read inside one transaction, and leaves the controller nothing to dereference.
     */
    @Transactional(readOnly = true)
    public Download calendarFor(UUID userId, UUID bookingId) {
        Booking booking = bookingService.requireVisibleBooking(userId, bookingId);

        if (booking.getStatus() != BookingStatus.ACCEPTED
                && booking.getStatus() != BookingStatus.COMPLETED) {
            throw ApiException.conflict("booking.not_confirmed",
                    "Only a confirmed booking has a calendar entry");
        }

        byte[] content = calendarWriter.write(new IcsCalendarWriter.CalendarEvent(
                booking.getReference(),
                booking.getOpportunity().getTitle(),
                booking.getOpportunity().getOrganisation().getName(),
                venueOf(booking),
                booking.getOpportunity().getSummary(),
                booking.getSlot().getSlotDate(),
                booking.getSlot().getStartTime(),
                booking.getSlot().getEndTime(),
                properties.appUrl() + "/opportunities/" + booking.getOpportunity().getId()));

        return new Download(content, "giveday-" + booking.getReference() + ".ics");
    }

    /**
     * The employer confirmation for a completed session, for the same reason as above.
     *
     * <p>The "must be complete" rule lives here rather than in the controller: it is a
     * business rule about what a confirmation means, so it belongs beside the read.
     */
    @Transactional(readOnly = true)
    public Download confirmationFor(UUID userId, UUID bookingId) {
        Booking booking = bookingService.requireVisibleBooking(userId, bookingId);

        if (booking.getStatus() != BookingStatus.COMPLETED) {
            throw ApiException.conflict("booking.not_completed",
                    "A confirmation is available once the session is marked complete");
        }

        byte[] content = pdfWriter.write(new VolunteeringConfirmationPdfWriter.Confirmation(
                booking.getReference(),
                booking.getOrganiser().getDisplayName(),
                booking.getCompanyName(),
                booking.getTeamName(),
                booking.getOpportunity().getOrganisation().getName(),
                booking.getOpportunity().getTitle(),
                venueOf(booking),
                booking.getSlot().getSlotDate(),
                booking.getSlot().getStartTime(),
                booking.getSlot().getEndTime(),
                booking.getPartySize(),
                BookingMapper.hoursOf(booking),
                booking.getStatus().name(),
                Instant.now(clock)));

        return new Download(content, "giveday-confirmation-" + booking.getReference() + ".pdf");
    }

    /** A human-readable place for the calendar entry and the confirmation. */
    private String venueOf(Booking booking) {
        if (booking.getOpportunity().isRemote()) {
            return "Remote";
        }
        StringBuilder venue = new StringBuilder();
        appendIfPresent(venue, booking.getOpportunity().getVenueName());
        appendIfPresent(venue, booking.getOpportunity().getAddressLine1());
        appendIfPresent(venue, booking.getOpportunity().getCity());
        appendIfPresent(venue, booking.getOpportunity().getPostcode());
        return venue.isEmpty() ? booking.getOpportunity().getOrganisation().getName() : venue.toString();
    }

    private void appendIfPresent(StringBuilder target, String value) {
        if (value == null || value.isBlank()) {
            return;
        }
        if (!target.isEmpty()) {
            target.append(", ");
        }
        target.append(value);
    }
}
