package com.giveday.service;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.Booking;
import com.giveday.dto.BookingResponse;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.support.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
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
 * Proves a slot cannot be overbooked by simultaneous acceptances.
 *
 * <p>This is the marketplace's most important invariant: if it breaks, volunteers turn up
 * to a session with no room for them.
 *
 * <p>Deliberately <b>not</b> {@code @Transactional} at the test level. A test-managed
 * transaction would make every thread share one connection and one snapshot, and the test
 * would pass without proving anything. Each worker calls the service directly so it gets
 * its own transaction and its own connection, exactly as two concurrent HTTP requests would.
 */
@Import(TestDataFactory.class)
class BookingConcurrencyTest extends AbstractPostgresTest {

    @Autowired
    private BookingService bookingService;

    @Autowired
    private TestDataFactory fixtures;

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
        bookingRepository.deleteAll();
        slotRepository.deleteAll();
        opportunityRepository.deleteAll();
        memberRepository.deleteAll();
        organisationRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    @DisplayName("Concurrent acceptances never exceed the slot capacity")
    void concurrentAcceptancesCannotOverbook() throws Exception {
        Organisation organisation = fixtures.verifiedOrganisation("Concurrency Trust");
        AppUser organiser = fixtures.volunteer("orgadmin@example.com");
        fixtures.member(organisation, organiser, OrganisationRole.ADMIN);
        UUID staffId = organiser.getId();

        Opportunity opportunity = fixtures.approvedOpportunity(organisation, "Popular day");
        // Capacity 4, with four competing requests of three people each. At most one can fit.
        OpportunitySlot slot = fixtures.slot(opportunity, LocalDate.now().plusDays(21),
                LocalTime.of(9, 0), LocalTime.of(16, 0), 4);

        int contenders = 4;
        List<UUID> bookingIds = new ArrayList<>();
        for (int i = 0; i < contenders; i++) {
            AppUser volunteer = fixtures.volunteer("racer" + i + "@example.com");
            Booking booking = fixtures.booking(opportunity, slot, volunteer, 3, BookingStatus.REQUESTED);
            bookingIds.add(booking.getId());
        }

        ExecutorService executor = Executors.newFixedThreadPool(contenders);
        CountDownLatch startGun = new CountDownLatch(1);
        AtomicInteger accepted = new AtomicInteger();
        AtomicInteger rejectedAsFull = new AtomicInteger();
        AtomicInteger otherFailures = new AtomicInteger();

        List<Future<?>> futures = new ArrayList<>();
        for (UUID bookingId : bookingIds) {
            futures.add(executor.submit(() -> {
                try {
                    // Every worker blocks here, so they contend for the lock together.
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

        // Exactly one party of three fits into a capacity of four.
        assertThat(accepted.get()).isEqualTo(1);
        assertThat(rejectedAsFull.get()).isEqualTo(contenders - 1);
        assertThat(otherFailures.get()).isZero();

        // The committed state is what really matters.
        int committed = bookingRepository.sumAcceptedPartySize(slot.getId());
        assertThat(committed).isEqualTo(3);
        assertThat(committed).isLessThanOrEqualTo(slot.getCapacity());
    }

    @Test
    @DisplayName("Capacity frees up when a confirmed booking is cancelled")
    void cancellingFreesCapacity() {
        Organisation organisation = fixtures.verifiedOrganisation("Capacity Trust");
        AppUser staff = fixtures.volunteer("staff@example.com");
        fixtures.member(organisation, staff, OrganisationRole.ADMIN);

        Opportunity opportunity = fixtures.approvedOpportunity(organisation, "Limited day");
        OpportunitySlot slot = fixtures.slot(opportunity, LocalDate.now().plusDays(21),
                LocalTime.of(9, 0), LocalTime.of(16, 0), 4);

        AppUser first = fixtures.volunteer("first@example.com");
        AppUser second = fixtures.volunteer("second@example.com");
        Booking firstBooking = fixtures.booking(opportunity, slot, first, 4, BookingStatus.REQUESTED);
        Booking secondBooking = fixtures.booking(opportunity, slot, second, 4, BookingStatus.REQUESTED);

        bookingService.accept(staff.getId(), firstBooking.getId(), null);

        // The slot is now full, so the second request cannot be accepted.
        assertThat(bookingRepository.sumAcceptedPartySize(slot.getId())).isEqualTo(4);
        org.assertj.core.api.Assertions.assertThatThrownBy(
                        () -> bookingService.accept(staff.getId(), secondBooking.getId(), null))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("full");

        bookingService.cancel(staff.getId(), firstBooking.getId(), "Weather");
        assertThat(bookingRepository.sumAcceptedPartySize(slot.getId())).isZero();

        // With the capacity released, the second request now fits.
        bookingService.accept(staff.getId(), secondBooking.getId(), null);
        assertThat(bookingRepository.sumAcceptedPartySize(slot.getId())).isEqualTo(4);
    }

    @Test
    @DisplayName("One volunteer cannot end up with two live bookings on the same date")
    void concurrentDuplicateRequestsCreateOnlyOneBooking() throws Exception {
        Organisation organisation = fixtures.verifiedOrganisation("Double Click Trust");
        Opportunity opportunity = fixtures.approvedOpportunity(organisation, "Popular morning");
        OpportunitySlot slot = fixtures.slot(opportunity, LocalDate.now().plusDays(21),
                LocalTime.of(9, 0), LocalTime.of(16, 0), 20);

        AppUser volunteer = fixtures.volunteer("doubleclicker@example.com");
        UUID volunteerId = volunteer.getId();

        // The same volunteer sending the same request several times at once: a double-clicked
        // button, or a client retrying after a timeout. The duplicate check in request() is
        // an unlocked read, so without the database constraint behind it every one of these
        // would be inserted.
        int attempts = 5;
        ExecutorService executor = Executors.newFixedThreadPool(attempts);
        CountDownLatch startGun = new CountDownLatch(1);
        AtomicInteger created = new AtomicInteger();
        AtomicInteger rejectedAsDuplicate = new AtomicInteger();
        AtomicInteger otherFailures = new AtomicInteger();

        List<Future<?>> futures = new ArrayList<>();
        for (int i = 0; i < attempts; i++) {
            futures.add(executor.submit(() -> {
                try {
                    startGun.await();
                    bookingService.request(volunteerId, new com.giveday.dto.BookingRequest(
                            opportunity.getId(), slot.getId(), 1, null, null, null));
                    created.incrementAndGet();
                } catch (ApiException e) {
                    if ("booking.duplicate".equals(e.getCode())) {
                        rejectedAsDuplicate.incrementAndGet();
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

        assertThat(created.get()).isEqualTo(1);
        assertThat(rejectedAsDuplicate.get()).isEqualTo(attempts - 1);
        assertThat(otherFailures.get()).isZero();

        // The committed state is the real assertion: exactly one live booking exists, so this
        // volunteer cannot take two shares of the slot.
        assertThat(bookingRepository.findAll().stream()
                .filter(b -> b.getSlot().getId().equals(slot.getId()))
                .filter(b -> b.getOrganiser().getId().equals(volunteerId))
                .count()).isEqualTo(1);
    }

    @Test
    @DisplayName("A request for more places than remain is refused up front, not at acceptance")
    void requestingMorePlacesThanRemainIsRefused() {
        Organisation organisation = fixtures.verifiedOrganisation("Nearly Full Trust");
        AppUser staff = fixtures.volunteer("nearlyfullstaff@example.com");
        fixtures.member(organisation, staff, OrganisationRole.ADMIN);

        Opportunity opportunity = fixtures.approvedOpportunity(organisation, "Nearly full day");
        OpportunitySlot slot = fixtures.slot(opportunity, LocalDate.now().plusDays(21),
                LocalTime.of(9, 0), LocalTime.of(16, 0), 6);

        // Four of the six places are taken by an accepted booking.
        AppUser incumbent = fixtures.volunteer("incumbent@example.com");
        Booking accepted = fixtures.booking(opportunity, slot, incumbent, 4, BookingStatus.REQUESTED);
        bookingService.accept(staff.getId(), accepted.getId(), null);

        AppUser latecomer = fixtures.volunteer("latecomer@example.com");
        org.assertj.core.api.Assertions.assertThatThrownBy(
                        () -> bookingService.request(latecomer.getId(), new com.giveday.dto.BookingRequest(
                                opportunity.getId(), slot.getId(), 3, null, null, null)))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("2 places");

        // Asking for exactly what is left still works — the check must not be off by one.
        BookingResponse fits = bookingService.request(latecomer.getId(),
                new com.giveday.dto.BookingRequest(opportunity.getId(), slot.getId(), 2, null, null, null));
        assertThat(fits).isNotNull();
    }
}
