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
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.repository.WaitlistEntryRepository;
import com.giveday.support.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Proves that a place freeing up on a full slot cannot be handed to more waitlisted
 * parties than actually fit, even when several of them are accepted at the same instant.
 *
 * <p>GiveDay does not auto-promote a waitlist entry into a booking: {@code
 * BookingService.cancel} only notifies whoever is waiting (see {@code notifyWaitlist}),
 * and it is then up to a volunteer to request the freed date themselves, exactly as they
 * would request any other date. That means the "promotion race" a waitlisted volunteer
 * actually faces is the ordinary {@code accept} race in {@link BookingService}, just
 * triggered by several people reacting to the same notification at once — {@code accept}
 * has no way of knowing a request came from someone who was waiting, so it must be just
 * as safe here as {@link BookingConcurrencyTest} already proves it is in general.
 *
 * <p>Not {@code @Transactional} at the test level, for the same reason as {@link
 * BookingConcurrencyTest}: a shared test transaction would give every thread the same
 * snapshot and the same connection, which would prove nothing about real concurrent
 * requests.
 */
@Import(TestDataFactory.class)
class WaitlistConcurrencyTest extends AbstractPostgresTest {

    @Autowired
    private BookingService bookingService;

    @Autowired
    private TestDataFactory fixtures;

    @Autowired
    private WaitlistEntryRepository waitlistRepository;

    @Autowired
    private BookingRepository bookingRepository;

    @Autowired
    private OpportunitySlotRepository slotRepository;

    @Autowired
    private OpportunityRepository opportunityRepository;

    @Autowired
    private OrganisationMemberRepository memberRepository;

    @Autowired
    private OrganisationRepository organisationRepository;

    @Autowired
    private AppUserRepository userRepository;

    @BeforeEach
    void clean() {
        waitlistRepository.deleteAll();
        bookingRepository.deleteAll();
        slotRepository.deleteAll();
        opportunityRepository.deleteAll();
        memberRepository.deleteAll();
        organisationRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    @DisplayName("Concurrently accepting several waitlisted parties' requests never exceeds the freed capacity")
    void concurrentPromotionsNeverExceedSlotCapacity() throws Exception {
        Organisation organisation = fixtures.verifiedOrganisation("Waitlist Trust");
        AppUser staff = fixtures.volunteer("waitlist-staff@example.com");
        fixtures.member(organisation, staff, OrganisationRole.ADMIN);
        UUID staffId = staff.getId();

        Opportunity opportunity = fixtures.approvedOpportunity(organisation, "Oversubscribed river clean");
        // Capacity 2, fully booked by one party of two.
        OpportunitySlot slot = fixtures.slot(opportunity, LocalDate.now().plusDays(21),
                LocalTime.of(9, 0), LocalTime.of(16, 0), 2);

        AppUser incumbent = fixtures.volunteer("incumbent@example.com");
        Booking incumbentBooking = fixtures.booking(opportunity, slot, incumbent, 2, BookingStatus.ACCEPTED);

        // Three volunteers were waiting for a place, each of whom - on being told a place
        // may have opened up - asks for a single spot on the same date.
        int waitingParties = 3;
        List<WaitlistEntry> waitlisted = new ArrayList<>();
        List<UUID> waitlistedBookingIds = new ArrayList<>();
        for (int i = 0; i < waitingParties; i++) {
            AppUser volunteer = fixtures.volunteer("waiter" + i + "@example.com");
            bookingService.joinWaitlist(volunteer.getId(), slot.getId(), 1);
            waitlisted.add(waitlistRepository.findBySlotIdAndUserId(slot.getId(), volunteer.getId()).orElseThrow());
            Booking request = fixtures.booking(opportunity, slot, volunteer, 1, BookingStatus.REQUESTED);
            waitlistedBookingIds.add(request.getId());
        }

        // Cancelling the incumbent's place frees the two spots and offers them to the two
        // longest-waiting volunteers.
        bookingService.cancel(staffId, incumbentBooking.getId(), "Change of plans");
        assertThat(bookingRepository.sumAcceptedPartySize(slot.getId())).isZero();

        ExecutorService executor = Executors.newFixedThreadPool(waitingParties);
        CountDownLatch startGun = new CountDownLatch(1);
        AtomicInteger accepted = new AtomicInteger();
        AtomicInteger rejectedAsFull = new AtomicInteger();
        AtomicInteger otherFailures = new AtomicInteger();

        List<Future<?>> futures = new ArrayList<>();
        for (UUID bookingId : waitlistedBookingIds) {
            futures.add(executor.submit(() -> {
                try {
                    // Every worker blocks here, so all three genuinely race for the lock.
                    startGun.await();
                    bookingService.accept(staffId, bookingId, null);
                    accepted.incrementAndGet();
                } catch (ApiException e) {
                    if ("booking.slot_full".equals(e.getCode())) {
                        rejectedAsFull.incrementAndGet();
                    } else {
                        otherFailures.incrementAndGet();
                    }
                } catch (Exception e) {
                    otherFailures.incrementAndGet();
                }
            }));
        }

        startGun.countDown();
        for (Future<?> future : futures) {
            future.get(60, TimeUnit.SECONDS);
        }
        executor.shutdown();
        assertThat(executor.awaitTermination(30, TimeUnit.SECONDS)).isTrue();

        // Two single-person requests fit into the freed capacity of two; the third cannot.
        assertThat(accepted.get()).isEqualTo(2);
        assertThat(rejectedAsFull.get()).isEqualTo(1);
        assertThat(otherFailures.get()).isZero();

        int committed = bookingRepository.sumAcceptedPartySize(slot.getId());
        assertThat(committed).isEqualTo(2);
        assertThat(committed).isLessThanOrEqualTo(slot.getCapacity());

        // Exactly two of the three requests are now ACCEPTED, and no booking was promoted
        // twice: each one settles into ACCEPTED or stays REQUESTED, never both or neither.
        long settledAsAccepted = waitlistedBookingIds.stream()
                .filter(id -> bookingRepository.findById(id).orElseThrow().getStatus() == BookingStatus.ACCEPTED)
                .count();
        long stillRequested = waitlistedBookingIds.stream()
                .filter(id -> bookingRepository.findById(id).orElseThrow().getStatus() == BookingStatus.REQUESTED)
                .count();
        assertThat(settledAsAccepted).isEqualTo(2);
        assertThat(stillRequested).isEqualTo(1);

        // The race for capacity must not corrupt the waitlist bookkeeping. Two places were
        // freed, so exactly two entries hold an offer and the third is still waiting — and
        // `accept()` itself never moves an entry, so the counts below are the promotion's
        // doing and nothing else's.
        //
        // (This assertion originally required every entry to stay WAITING, on the premise
        // that nothing ever promoted them. That premise ended when waitlist promotion was
        // built: a cancellation now offers the freed places rather than announcing them to
        // everyone and letting them race.)
        List<WaitlistStatus> statuses = waitlisted.stream()
                .map(entry -> waitlistRepository.findById(entry.getId()).orElseThrow().getStatus())
                .toList();
        assertThat(statuses.stream().filter(WaitlistStatus.INVITED::equals)).hasSize(2);
        assertThat(statuses.stream().filter(WaitlistStatus.WAITING::equals)).hasSize(1);
        assertThat(statuses).doesNotContain(WaitlistStatus.CONVERTED);
    }

    @Test
    @DisplayName("When only one place frees up, exactly one of several competing waitlisted parties wins it")
    void onlyOneWaitlistedPartyIsPromotedWhenASingleSpaceFreesUp() throws Exception {
        Organisation organisation = fixtures.verifiedOrganisation("Single Space Trust");
        AppUser staff = fixtures.volunteer("single-space-staff@example.com");
        fixtures.member(organisation, staff, OrganisationRole.ADMIN);
        UUID staffId = staff.getId();

        Opportunity opportunity = fixtures.approvedOpportunity(organisation, "Popular workshop");
        // Capacity 3, with two people already accepted, leaving exactly one free space.
        OpportunitySlot slot = fixtures.slot(opportunity, LocalDate.now().plusDays(21),
                LocalTime.of(9, 0), LocalTime.of(16, 0), 3);
        AppUser holder = fixtures.volunteer("holder@example.com");
        fixtures.booking(opportunity, slot, holder, 2, BookingStatus.ACCEPTED);

        // Two waitlisted volunteers both chase the single remaining space.
        AppUser waiterOne = fixtures.volunteer("single-waiter-1@example.com");
        AppUser waiterTwo = fixtures.volunteer("single-waiter-2@example.com");
        bookingService.joinWaitlist(waiterOne.getId(), slot.getId(), 1);
        bookingService.joinWaitlist(waiterTwo.getId(), slot.getId(), 1);
        Booking requestOne = fixtures.booking(opportunity, slot, waiterOne, 1, BookingStatus.REQUESTED);
        Booking requestTwo = fixtures.booking(opportunity, slot, waiterTwo, 1, BookingStatus.REQUESTED);

        ExecutorService executor = Executors.newFixedThreadPool(2);
        CountDownLatch startGun = new CountDownLatch(1);
        AtomicInteger accepted = new AtomicInteger();
        AtomicInteger rejectedAsFull = new AtomicInteger();

        List<Future<?>> futures = new ArrayList<>();
        for (UUID bookingId : List.of(requestOne.getId(), requestTwo.getId())) {
            futures.add(executor.submit(() -> {
                try {
                    startGun.await();
                    bookingService.accept(staffId, bookingId, null);
                    accepted.incrementAndGet();
                } catch (ApiException e) {
                    if ("booking.slot_full".equals(e.getCode())) {
                        rejectedAsFull.incrementAndGet();
                    }
                } catch (Exception ignored) {
                    // Counted implicitly by neither counter incrementing; asserted below.
                }
            }));
        }

        startGun.countDown();
        for (Future<?> future : futures) {
            future.get(60, TimeUnit.SECONDS);
        }
        executor.shutdown();
        assertThat(executor.awaitTermination(30, TimeUnit.SECONDS)).isTrue();

        assertThat(accepted.get()).isEqualTo(1);
        assertThat(rejectedAsFull.get()).isEqualTo(1);
        assertThat(bookingRepository.sumAcceptedPartySize(slot.getId())).isEqualTo(3);
    }
}
