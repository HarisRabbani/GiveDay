package com.giveday.service;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.Booking;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.repository.BookingRepository;
import com.giveday.support.ApiException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * The two downloads a volunteer takes away from a session: the calendar entry and the
 * employer confirmation.
 *
 * <p>These exist because the writers were unit tested and the <b>wiring</b> was not. Both
 * downloads returned 500 in a running application: the controller loaded the booking in one
 * transaction, which closed, and the service then walked the detached entity's lazy
 * associations. `IcsCalendarWriterTest` passed throughout, because it hands the writer plain
 * values and never touches an entity. A test that goes through the service is the only kind
 * that would have caught it, so that is what this is.
 */
@Import(TestDataFactory.class)
class VolunteeringRecordIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private VolunteeringRecordService records;
    @Autowired
    private BookingService bookingService;
    @Autowired
    private TestDataFactory fixtures;
    @Autowired
    private BookingRepository bookingRepository;

    private String unique(String prefix) {
        return prefix + "-" + UUID.randomUUID() + "@example.com";
    }

    private record Scene(AppUser volunteer, AppUser staff, Booking booking) {
    }

    /** A booking in the given state, on a date in the past where that makes sense. */
    private Scene scene(String name, BookingStatus status) {
        Organisation organisation = fixtures.verifiedOrganisation(name + " Trust");
        AppUser staff = fixtures.volunteer(unique(name + "-staff"));
        fixtures.member(organisation, staff, OrganisationRole.ADMIN);

        Opportunity opportunity = fixtures.approvedOpportunity(organisation, name + " session");
        OpportunitySlot slot = fixtures.slot(opportunity, LocalDate.now().plusDays(21),
                LocalTime.of(9, 30), LocalTime.of(16, 0), 10);

        AppUser volunteer = fixtures.volunteer(unique(name + "-volunteer"));
        Booking booking = fixtures.booking(opportunity, slot, volunteer, 2, status);
        return new Scene(volunteer, staff, booking);
    }

    @Test
    @DisplayName("A confirmed booking yields a real calendar file")
    void calendarIsAValidIcsFile() {
        Scene scene = scene("Calendar", BookingStatus.ACCEPTED);

        var download = records.calendarFor(scene.volunteer().getId(), scene.booking().getId());
        String ics = new String(download.content(), StandardCharsets.UTF_8);

        // Enough structure that a calendar application would actually accept it.
        assertThat(ics).contains("BEGIN:VCALENDAR");
        assertThat(ics).contains("BEGIN:VEVENT");
        assertThat(ics).contains("END:VEVENT");
        assertThat(ics).contains("END:VCALENDAR");
        assertThat(ics).contains("DTSTART");
        assertThat(ics).contains("DTEND");

        // And it describes this booking, rather than being an empty shell — which is the
        // part that used to throw, because every one of these is a lazy association.
        assertThat(ics).contains("Calendar session");
        assertThat(ics).contains("Calendar Trust");

        assertThat(download.filename()).endsWith(".ics");
        assertThat(download.filename()).contains(scene.booking().getReference());
    }

    @Test
    @DisplayName("A completed booking yields a real PDF confirmation")
    void confirmationIsAValidPdf() {
        Scene scene = scene("Confirmation", BookingStatus.COMPLETED);

        var download = records.confirmationFor(scene.volunteer().getId(), scene.booking().getId());

        // A PDF, not an error page or an empty array.
        assertThat(download.content()).isNotEmpty();
        assertThat(new String(download.content(), 0, 4, StandardCharsets.ISO_8859_1)).isEqualTo("%PDF");
        assertThat(download.content().length).isGreaterThan(500);

        assertThat(download.filename()).endsWith(".pdf");
        assertThat(download.filename()).contains(scene.booking().getReference());
    }

    @Test
    @DisplayName("A confirmation is refused until the session has actually happened")
    void confirmationNeedsACompletedBooking() {
        Scene scene = scene("Premature", BookingStatus.ACCEPTED);

        // A confirmation an employer relies on must not be obtainable for a session nobody
        // has turned up to yet.
        assertThatThrownBy(() ->
                records.confirmationFor(scene.volunteer().getId(), scene.booking().getId()))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("complete");
    }

    @Test
    @DisplayName("A calendar entry is refused for a booking nobody has confirmed")
    void calendarNeedsAConfirmedBooking() {
        Scene scene = scene("Unconfirmed", BookingStatus.REQUESTED);

        assertThatThrownBy(() ->
                records.calendarFor(scene.volunteer().getId(), scene.booking().getId()))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("confirmed");
    }

    @Test
    @DisplayName("Neither download is available to somebody else's booking")
    void downloadsAreScopedToTheirBooking() {
        Scene scene = scene("Private", BookingStatus.COMPLETED);
        AppUser stranger = fixtures.volunteer(unique("record-stranger"));

        assertThatThrownBy(() -> records.confirmationFor(stranger.getId(), scene.booking().getId()))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> records.calendarFor(stranger.getId(), scene.booking().getId()))
                .isInstanceOf(ApiException.class);
    }

    @Test
    @DisplayName("Volunteering history lists completed sessions")
    void historyListsCompletedSessions() {
        Scene scene = scene("History", BookingStatus.COMPLETED);

        var history = records.history(scene.volunteer().getId(),
                org.springframework.data.domain.PageRequest.of(0, 10));

        assertThat(history.items()).isNotEmpty();
        assertThat(bookingRepository.findById(scene.booking().getId()).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.COMPLETED);
    }
}
