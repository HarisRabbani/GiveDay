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
import com.giveday.domain.WaitlistEntry;
import com.giveday.domain.WaitlistStatus;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.WaitlistEntryRepository;
import com.giveday.support.ApiException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * A waiting list should behave like a queue, not a starting pistol.
 *
 * <p>Cancelling a booking used to notify everybody waiting and leave them to race for the
 * place, which rewards whoever happens to be holding their phone. These tests pin down the
 * behaviour that replaced it: the freed places are offered to the longest-waiting
 * volunteers in turn, an offer holds the place for a bounded time, and an offer nobody
 * answers is reclaimed and passed on.
 */
@Import(TestDataFactory.class)
class WaitlistPromotionTest extends AbstractPostgresTest {

    @Autowired
    private BookingService bookingService;
    @Autowired
    private TestDataFactory fixtures;
    @Autowired
    private WaitlistEntryRepository waitlistRepository;
    @Autowired
    private BookingRepository bookingRepository;
    @Autowired
    private com.giveday.repository.OpportunitySlotRepository slotRepository;

    private record Scene(Organisation organisation, AppUser staff, Opportunity opportunity,
                         OpportunitySlot slot) {
    }

    private Scene scene(String name, int capacity, boolean waitlistEnabled) {
        Organisation organisation = fixtures.verifiedOrganisation(name + " Trust");
        AppUser staff = fixtures.volunteer("staff-" + name + "@example.com");
        fixtures.member(organisation, staff, OrganisationRole.ADMIN);
        Opportunity opportunity = fixtures.approvedOpportunity(organisation, name + " day");
        OpportunitySlot slot = fixtures.slot(opportunity, LocalDate.now().plusDays(30),
                LocalTime.of(9, 0), LocalTime.of(16, 0), capacity);
        slot.setWaitlistEnabled(waitlistEnabled);
        return new Scene(organisation, staff, opportunity, slotRepository.saveAndFlush(slot));
    }

    /** Fills the slot with an accepted booking, so the next cancellation frees that capacity. */
    private Booking fillSlot(Scene scene, String email, int partySize) {
        AppUser volunteer = fixtures.volunteer(email);
        Booking booking = fixtures.booking(scene.opportunity(), scene.slot(), volunteer,
                partySize, BookingStatus.REQUESTED);
        bookingService.accept(scene.staff().getId(), booking.getId(), null);
        return booking;
    }

    private WaitlistEntry waitlistEntry(OpportunitySlot slot, AppUser user) {
        return waitlistRepository.findBySlotIdAndUserId(slot.getId(), user.getId()).orElseThrow();
    }

    @Test
    @DisplayName("A freed place is offered to the longest-waiting volunteer, not to everybody")
    void aFreedPlaceIsOfferedInJoinOrder() {
        Scene scene = scene("Queue", 2, true);
        Booking incumbent = fillSlot(scene, "queue-incumbent@example.com", 2);

        AppUser first = fixtures.volunteer("queue-first@example.com");
        AppUser second = fixtures.volunteer("queue-second@example.com");
        bookingService.joinWaitlist(first.getId(), scene.slot().getId(), 1);
        bookingService.joinWaitlist(second.getId(), scene.slot().getId(), 1);

        // Two places free up, so both are offered one — in the order they joined.
        bookingService.cancel(scene.staff().getId(), incumbent.getId(), "Plans changed");

        assertThat(waitlistEntry(scene.slot(), first).getStatus()).isEqualTo(WaitlistStatus.INVITED);
        assertThat(waitlistEntry(scene.slot(), second).getStatus()).isEqualTo(WaitlistStatus.INVITED);
    }

    @Test
    @DisplayName("Only as many places are offered as were actually freed")
    void neverOffersMoreThanWasFreed() {
        Scene scene = scene("Scarce", 3, true);
        Booking incumbent = fillSlot(scene, "scarce-incumbent@example.com", 1);
        fillSlot(scene, "scarce-other@example.com", 2);

        AppUser first = fixtures.volunteer("scarce-first@example.com");
        AppUser second = fixtures.volunteer("scarce-second@example.com");
        AppUser third = fixtures.volunteer("scarce-third@example.com");
        bookingService.joinWaitlist(first.getId(), scene.slot().getId(), 1);
        bookingService.joinWaitlist(second.getId(), scene.slot().getId(), 1);
        bookingService.joinWaitlist(third.getId(), scene.slot().getId(), 1);

        // Exactly one place frees up, so exactly one offer goes out.
        bookingService.cancel(scene.staff().getId(), incumbent.getId(), "Plans changed");

        assertThat(waitlistEntry(scene.slot(), first).getStatus()).isEqualTo(WaitlistStatus.INVITED);
        assertThat(waitlistEntry(scene.slot(), second).getStatus()).isEqualTo(WaitlistStatus.WAITING);
        assertThat(waitlistEntry(scene.slot(), third).getStatus()).isEqualTo(WaitlistStatus.WAITING);
    }

    @Test
    @DisplayName("A party too large for the freed place is passed over rather than blocking the queue")
    void aPartyTooLargeDoesNotBlockTheQueue() {
        Scene scene = scene("Blocking", 4, true);
        Booking incumbent = fillSlot(scene, "blocking-incumbent@example.com", 1);
        fillSlot(scene, "blocking-other@example.com", 3);

        AppUser bigGroup = fixtures.volunteer("blocking-big@example.com");
        AppUser soloVolunteer = fixtures.volunteer("blocking-solo@example.com");
        bookingService.joinWaitlist(bigGroup.getId(), scene.slot().getId(), 4);
        bookingService.joinWaitlist(soloVolunteer.getId(), scene.slot().getId(), 1);

        // One place frees. The group of four cannot take it; the solo volunteer behind them
        // should not be held up by that.
        bookingService.cancel(scene.staff().getId(), incumbent.getId(), "Plans changed");

        assertThat(waitlistEntry(scene.slot(), bigGroup).getStatus()).isEqualTo(WaitlistStatus.WAITING);
        assertThat(waitlistEntry(scene.slot(), soloVolunteer).getStatus()).isEqualTo(WaitlistStatus.INVITED);
    }

    @Test
    @DisplayName("Nobody is promoted when the organisation switched the waiting list off")
    void promotionRespectsTheWaitlistSetting() {
        Scene scene = scene("Disabled", 2, true);
        Booking incumbent = fillSlot(scene, "disabled-incumbent@example.com", 2);

        AppUser waiting = fixtures.volunteer("disabled-waiting@example.com");
        bookingService.joinWaitlist(waiting.getId(), scene.slot().getId(), 1);

        // The organisation turns the waiting list off after people have joined. Persisted,
        // because the service reloads the slot rather than trusting this object.
        scene.slot().setWaitlistEnabled(false);
        slotRepository.saveAndFlush(scene.slot());
        bookingService.cancel(scene.staff().getId(), incumbent.getId(), "Plans changed");

        assertThat(waitlistEntry(scene.slot(), waiting).getStatus()).isEqualTo(WaitlistStatus.WAITING);
    }

    @Test
    @DisplayName("An offered place can be taken up, and becomes a real booking")
    void anOfferCanBeTakenUp() {
        Scene scene = scene("Claim", 2, true);
        Booking incumbent = fillSlot(scene, "claim-incumbent@example.com", 2);

        AppUser waiting = fixtures.volunteer("claim-waiting@example.com");
        bookingService.joinWaitlist(waiting.getId(), scene.slot().getId(), 1);
        bookingService.cancel(scene.staff().getId(), incumbent.getId(), "Plans changed");

        bookingService.claimWaitlistOffer(waiting.getId(), scene.slot().getId());

        assertThat(waitlistEntry(scene.slot(), waiting).getStatus()).isEqualTo(WaitlistStatus.CONVERTED);

        // A real booking request, subject to every ordinary rule — not a back door that
        // writes an accepted booking straight into the slot.
        List<Booking> theirs = bookingRepository.findAll().stream()
                .filter(b -> b.getOrganiser().getId().equals(waiting.getId()))
                .toList();
        assertThat(theirs).hasSize(1);
        assertThat(theirs.get(0).getStatus()).isEqualTo(BookingStatus.REQUESTED);
    }

    @Test
    @DisplayName("Somebody who was never offered a place cannot claim one")
    void claimingWithoutAnOfferIsRefused() {
        Scene scene = scene("Uninvited", 2, true);
        fillSlot(scene, "uninvited-incumbent@example.com", 2);

        AppUser waiting = fixtures.volunteer("uninvited-waiting@example.com");
        bookingService.joinWaitlist(waiting.getId(), scene.slot().getId(), 1);

        // Still WAITING: nothing has been cancelled, so no place has been offered.
        assertThatThrownBy(() -> bookingService.claimWaitlistOffer(waiting.getId(), scene.slot().getId()))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("not been offered");
    }

    @Test
    @DisplayName("An unanswered offer is reclaimed and passed to the next person waiting")
    void anUnansweredOfferIsPassedOn() {
        Scene scene = scene("Reclaim", 2, true);
        Booking incumbent = fillSlot(scene, "reclaim-incumbent@example.com", 2);

        AppUser first = fixtures.volunteer("reclaim-first@example.com");
        AppUser second = fixtures.volunteer("reclaim-second@example.com");
        bookingService.joinWaitlist(first.getId(), scene.slot().getId(), 2);
        bookingService.joinWaitlist(second.getId(), scene.slot().getId(), 2);

        // Two places free; the first in the queue is offered both and does not answer.
        bookingService.cancel(scene.staff().getId(), incumbent.getId(), "Plans changed");
        assertThat(waitlistEntry(scene.slot(), first).getStatus()).isEqualTo(WaitlistStatus.INVITED);
        assertThat(waitlistEntry(scene.slot(), second).getStatus()).isEqualTo(WaitlistStatus.WAITING);

        // Age the offer past its time to answer, rather than waiting out the real TTL.
        WaitlistEntry stale = waitlistEntry(scene.slot(), first);
        stale.setInvitedAt(Instant.now().minusSeconds(60 * 60 * 24 * 30));
        waitlistRepository.saveAndFlush(stale);

        bookingService.reclaimUnansweredWaitlistOffers();

        // The place moves on, and the first volunteer keeps their place in the queue rather
        // than being dropped.
        assertThat(waitlistEntry(scene.slot(), second).getStatus()).isEqualTo(WaitlistStatus.INVITED);
        assertThat(waitlistEntry(scene.slot(), first).getStatus()).isEqualTo(WaitlistStatus.WAITING);
    }

    @Test
    @DisplayName("An offer that has run out of time cannot still be claimed")
    void anExpiredOfferCannotBeClaimed() {
        Scene scene = scene("Expired", 2, true);
        Booking incumbent = fillSlot(scene, "expired-incumbent@example.com", 2);

        AppUser waiting = fixtures.volunteer("expired-waiting@example.com");
        bookingService.joinWaitlist(waiting.getId(), scene.slot().getId(), 1);
        bookingService.cancel(scene.staff().getId(), incumbent.getId(), "Plans changed");

        WaitlistEntry stale = waitlistEntry(scene.slot(), waiting);
        stale.setInvitedAt(Instant.now().minusSeconds(60 * 60 * 24 * 30));
        waitlistRepository.saveAndFlush(stale);

        assertThatThrownBy(() -> bookingService.claimWaitlistOffer(waiting.getId(), scene.slot().getId()))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("expired");
    }
}
