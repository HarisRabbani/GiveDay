package com.giveday.service;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.AppUser;
import com.giveday.domain.Booking;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.MembershipStatus;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.SlotStatus;
import com.giveday.domain.WaitlistEntry;
import com.giveday.domain.WaitlistStatus;
import com.giveday.dto.BookingRequest;
import com.giveday.mapper.BookingMapper;
import com.giveday.dto.BookingResponse;
import com.giveday.dto.PageResponse;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.notification.NotificationType;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.WaitlistEntryRepository;
import com.giveday.support.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Pageable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * The booking workflow: request, accept, decline, withdraw, cancel and complete.
 *
 * <p>The invariant this class exists to protect is that a slot cannot be overbooked. Only
 * ACCEPTED bookings consume capacity, and acceptance takes a pessimistic write lock on the
 * slot before recomputing that capacity, so two organisation users clicking "accept" at the
 * same moment serialise rather than both seeing a stale total.
 */
@Service
public class BookingService {

    private static final Logger log = LoggerFactory.getLogger(BookingService.class);
    private static final ZoneId UK = ZoneId.of("Europe/London");

    /** Unambiguous alphabet: no I, O, 0 or 1, so a reference can be read aloud. */
    private static final String REFERENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();

    /** Statuses that mean the volunteer still has a live claim on the slot. */
    private static final Set<BookingStatus> ACTIVE_STATUSES =
            Set.of(BookingStatus.REQUESTED, BookingStatus.ACCEPTED);

    private final BookingRepository bookingRepository;
    private final OpportunitySlotRepository slotRepository;
    private final OpportunityRepository opportunityRepository;
    private final AppUserRepository userRepository;
    private final OrganisationMemberRepository memberRepository;
    private final WaitlistEntryRepository waitlistRepository;
    private final OrganisationAccess access;
    private final BookingMapper mapper;
    private final NotificationDispatcher notifications;
    private final Optional<ConversationStarter> conversations;
    private final GiveDayProperties properties;
    private final Clock clock;

    public BookingService(BookingRepository bookingRepository,
                          OpportunitySlotRepository slotRepository,
                          OpportunityRepository opportunityRepository,
                          AppUserRepository userRepository,
                          OrganisationMemberRepository memberRepository,
                          WaitlistEntryRepository waitlistRepository,
                          OrganisationAccess access,
                          BookingMapper mapper,
                          NotificationDispatcher notifications,
                          Optional<ConversationStarter> conversations,
                          GiveDayProperties properties,
                          Clock clock) {
        this.bookingRepository = bookingRepository;
        this.slotRepository = slotRepository;
        this.opportunityRepository = opportunityRepository;
        this.userRepository = userRepository;
        this.memberRepository = memberRepository;
        this.waitlistRepository = waitlistRepository;
        this.access = access;
        this.mapper = mapper;
        this.notifications = notifications;
        this.conversations = conversations;
        this.properties = properties;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ request

    @Transactional
    public BookingResponse request(UUID userId, BookingRequest request) {
        AppUser organiser = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account"));
        Opportunity opportunity = opportunityRepository.findDetailById(request.opportunityId())
                .orElseThrow(() -> ApiException.notFound("Opportunity"));
        OpportunitySlot slot = slotRepository.findById(request.slotId())
                .orElseThrow(() -> ApiException.notFound("Date"));

        if (!slot.getOpportunity().getId().equals(opportunity.getId())) {
            throw ApiException.badRequest("booking.slot_mismatch",
                    "That date does not belong to this opportunity");
        }
        if (opportunity.getModerationStatus() != ModerationStatus.APPROVED
                || opportunity.getOrganisation().getStatus() != OrganisationStatus.VERIFIED) {
            throw ApiException.conflict("booking.not_bookable",
                    "This opportunity is not currently accepting bookings");
        }
        if (slot.getStatus() != SlotStatus.OPEN) {
            throw ApiException.conflict("booking.slot_closed", "That date is not open for bookings");
        }
        if (slot.getSlotDate().isBefore(today())) {
            throw ApiException.conflict("booking.slot_past", "That date has already passed");
        }

        int partySize = request.partySize();
        if (partySize < opportunity.getMinGroupSize() || partySize > opportunity.getMaxGroupSize()) {
            throw ApiException.unprocessable("booking.party_size",
                    "This opportunity takes between " + opportunity.getMinGroupSize()
                            + " and " + opportunity.getMaxGroupSize() + " people");
        }
        long daysAway = java.time.temporal.ChronoUnit.DAYS.between(today(), slot.getSlotDate());
        if (daysAway < opportunity.getMinNoticeDays()) {
            throw ApiException.unprocessable("booking.notice_period",
                    "This organisation needs at least " + opportunity.getMinNoticeDays()
                            + " days' notice");
        }
        if (bookingRepository.existsBySlotIdAndOrganiserIdAndStatusIn(slot.getId(), userId, ACTIVE_STATUSES)) {
            throw ApiException.conflict("booking.duplicate",
                    "You already have a booking for this date");
        }

        // A courtesy check so the volunteer hears "there are only 2 places left" now, rather
        // than having the organisation decline them later. It is deliberately NOT the
        // capacity invariant: requests do not reserve anything, so this figure can move
        // between here and the decision. The guarantee lives in accept(), which takes a
        // write lock on the slot before it commits.
        int remaining = slot.getCapacity() - bookingRepository.sumAcceptedPartySize(slot.getId());
        if (partySize > remaining) {
            throw ApiException.unprocessable("booking.insufficient_capacity",
                    remaining <= 0
                            ? "This date is now full"
                            : "Only " + remaining + (remaining == 1 ? " place is" : " places are")
                                    + " left on this date");
        }

        Booking booking = new Booking();
        booking.setReference(generateReference());
        booking.setOpportunity(opportunity);
        booking.setSlot(slot);
        booking.setOrganiser(organiser);
        booking.setPartySize(partySize);
        booking.setCompanyName(blankToNull(request.companyName()));
        booking.setTeamName(blankToNull(request.teamName()));
        booking.setVolunteerMessage(blankToNull(request.volunteerMessage()));
        booking.setStatus(BookingStatus.REQUESTED);
        booking.setRequestedAt(Instant.now(clock));

        try {
            bookingRepository.saveAndFlush(booking);
        } catch (DataIntegrityViolationException e) {
            // The duplicate check above is an unlocked read, so two requests sent at once —
            // a double-clicked button, or a client retrying after a timeout — can both pass
            // it. `ux_booking_live_per_volunteer_slot` is what actually enforces the rule;
            // this turns the loser of that race into the same answer the pre-check gives.
            throw ApiException.conflict("booking.duplicate",
                    "You already have a booking for this date");
        }

        notifyOrganisation(booking, NotificationType.BOOKING_REQUESTED,
                "New booking request",
                organiser.getDisplayName() + " asked to join " + opportunity.getTitle()
                        + " on " + slot.getSlotDate());

        return describe(booking, userId);
    }

    // ------------------------------------------------------------------ organisation decisions

    /**
     * Accepts a request, reserving capacity.
     *
     * <p>The slot row is locked for the duration of the transaction before capacity is
     * recomputed, which is what makes concurrent acceptances safe.
     */
    @Transactional
    public BookingResponse accept(UUID userId, UUID bookingId, String organisationResponse) {
        Booking booking = require(bookingId);
        access.requireMember(userId, booking.getOpportunity().getOrganisation().getId());

        if (booking.getStatus() != BookingStatus.REQUESTED) {
            throw ApiException.conflict("booking.not_pending",
                    "Only a pending request can be accepted");
        }

        // Take the write lock first; everything below reads committed state.
        OpportunitySlot slot = slotRepository.findByIdForUpdate(booking.getSlot().getId())
                .orElseThrow(() -> ApiException.notFound("Date"));

        int alreadyAccepted = bookingRepository.sumAcceptedPartySize(slot.getId());
        int remaining = slot.getCapacity() - alreadyAccepted;
        if (booking.getPartySize() > remaining) {
            throw ApiException.conflict("booking.slot_full",
                    remaining <= 0
                            ? "This date is now full"
                            : "Only " + remaining + " place" + (remaining == 1 ? "" : "s")
                                    + " remain on this date");
        }

        booking.setStatus(BookingStatus.ACCEPTED);
        booking.setAcceptedAt(Instant.now(clock));
        booking.setOrganisationResponse(blankToNull(organisationResponse));

        conversations.ifPresent(starter -> starter.startOrFindBookingConversation(booking.getId()));

        notifications.dispatch(new NotificationDispatcher.Request(
                booking.getOrganiser().getId(), NotificationType.BOOKING_ACCEPTED,
                "Your booking is confirmed",
                booking.getOpportunity().getTitle() + " on " + slot.getSlotDate()
                        + ". Reference " + booking.getReference() + ".",
                "/my/bookings", "BOOKING", booking.getId()));

        return describe(booking, userId);
    }

    @Transactional
    public BookingResponse decline(UUID userId, UUID bookingId, String organisationResponse) {
        Booking booking = require(bookingId);
        access.requireMember(userId, booking.getOpportunity().getOrganisation().getId());

        if (booking.getStatus() != BookingStatus.REQUESTED) {
            throw ApiException.conflict("booking.not_pending",
                    "Only a pending request can be declined");
        }
        booking.setStatus(BookingStatus.DECLINED);
        booking.setDeclinedAt(Instant.now(clock));
        booking.setOrganisationResponse(blankToNull(organisationResponse));

        notifications.dispatch(new NotificationDispatcher.Request(
                booking.getOrganiser().getId(), NotificationType.BOOKING_DECLINED,
                "Your booking request was declined",
                booking.getOpportunity().getTitle() + " on " + booking.getSlot().getSlotDate(),
                "/my/bookings", "BOOKING", booking.getId()));

        return describe(booking, userId);
    }

    @Transactional
    public BookingResponse complete(UUID userId, UUID bookingId) {
        Booking booking = require(bookingId);
        access.requireMember(userId, booking.getOpportunity().getOrganisation().getId());

        if (booking.getStatus() != BookingStatus.ACCEPTED) {
            throw ApiException.conflict("booking.not_accepted",
                    "Only a confirmed booking can be completed");
        }
        if (booking.getSlot().getSlotDate().isAfter(today())) {
            throw ApiException.conflict("booking.not_yet_happened",
                    "This session has not happened yet");
        }

        booking.setStatus(BookingStatus.COMPLETED);
        booking.setCompletedAt(Instant.now(clock));

        notifications.dispatch(new NotificationDispatcher.Request(
                booking.getOrganiser().getId(), NotificationType.REVIEW_REQUESTED,
                "How did it go?",
                "Leave a review for " + booking.getOpportunity().getTitle(),
                "/my/reviews", "BOOKING", booking.getId()));

        return describe(booking, userId);
    }

    @Transactional
    public BookingResponse markNoShow(UUID userId, UUID bookingId) {
        Booking booking = require(bookingId);
        access.requireMember(userId, booking.getOpportunity().getOrganisation().getId());

        if (booking.getStatus() != BookingStatus.ACCEPTED) {
            throw ApiException.conflict("booking.not_accepted",
                    "Only a confirmed booking can be marked as a no-show");
        }
        if (booking.getSlot().getSlotDate().isAfter(today())) {
            throw ApiException.conflict("booking.not_yet_happened",
                    "This session has not happened yet");
        }
        booking.setStatus(BookingStatus.NO_SHOW);
        booking.setCompletedAt(Instant.now(clock));
        return describe(booking, userId);
    }

    // ------------------------------------------------------------------ volunteer actions

    @Transactional
    public BookingResponse withdraw(UUID userId, UUID bookingId) {
        Booking booking = require(bookingId);
        requireOrganiser(booking, userId);

        if (booking.getStatus() != BookingStatus.REQUESTED) {
            throw ApiException.conflict("booking.not_pending",
                    "Only a request that has not been answered can be withdrawn. "
                            + "Cancel a confirmed booking instead.");
        }
        booking.setStatus(BookingStatus.WITHDRAWN);
        booking.setWithdrawnAt(Instant.now(clock));

        notifyOrganisation(booking, NotificationType.BOOKING_WITHDRAWN,
                "A booking request was withdrawn",
                booking.getOrganiser().getDisplayName() + " withdrew their request for "
                        + booking.getOpportunity().getTitle());

        return describe(booking, userId);
    }

    /** Cancels a confirmed booking from either side, freeing the capacity it held. */
    @Transactional
    public BookingResponse cancel(UUID userId, UUID bookingId, String reason) {
        Booking booking = require(bookingId);

        boolean isOrganiser = booking.getOrganiser().getId().equals(userId);
        boolean isOrganisation = access.isMember(userId, booking.getOpportunity()
                .getOrganisation().getId());
        if (!isOrganiser && !isOrganisation) {
            throw ApiException.forbidden("You cannot cancel this booking");
        }
        if (booking.getStatus() != BookingStatus.ACCEPTED) {
            throw ApiException.conflict("booking.not_accepted",
                    "Only a confirmed booking can be cancelled");
        }

        booking.setStatus(BookingStatus.CANCELLED);
        booking.setCancelledAt(Instant.now(clock));
        booking.setCancellationReason(reason);

        if (isOrganiser) {
            notifyOrganisation(booking, NotificationType.BOOKING_CANCELLED,
                    "A booking was cancelled",
                    booking.getOrganiser().getDisplayName() + " cancelled their place on "
                            + booking.getOpportunity().getTitle());
        } else {
            notifications.dispatch(new NotificationDispatcher.Request(
                    booking.getOrganiser().getId(), NotificationType.BOOKING_CANCELLED,
                    "Your booking was cancelled",
                    booking.getOpportunity().getTitle() + " on " + booking.getSlot().getSlotDate()
                            + (reason == null ? "" : " - " + reason),
                    "/my/bookings", "BOOKING", booking.getId()));
        }

        // Capacity has just been freed, so anyone waiting is worth telling.
        promoteWaitlist(booking.getSlot());

        return describe(booking, userId);
    }

    // ------------------------------------------------------------------ reads

    @Transactional(readOnly = true)
    public BookingResponse get(UUID userId, UUID bookingId) {
        Booking booking = require(bookingId);
        requireVisible(booking, userId);
        return describe(booking, userId);
    }

    @Transactional(readOnly = true)
    public PageResponse<BookingResponse> listForVolunteer(UUID userId, BookingStatus status,
                                                          boolean upcomingOnly, Pageable pageable) {
        if (upcomingOnly) {
            return PageResponse.of(bookingRepository.findUpcomingForOrganiser(userId,
                    ACTIVE_STATUSES, today(), pageable), booking -> describe(booking, userId));
        }
        return PageResponse.of(bookingRepository.findForOrganiser(userId, status, pageable),
                booking -> describe(booking, userId));
    }

    @Transactional(readOnly = true)
    public PageResponse<BookingResponse> listForOrganisation(UUID userId, UUID organisationId,
                                                             BookingStatus status, LocalDate from,
                                                             LocalDate to, UUID opportunityId,
                                                             UUID slotId, Pageable pageable) {
        access.requireMember(userId, organisationId);
        return PageResponse.of(bookingRepository.findForOrganisation(organisationId, status, from, to,
                opportunityId, slotId, pageable), booking -> describe(booking, userId));
    }

    @Transactional(readOnly = true)
    public PageResponse<BookingResponse> upcomingTeams(UUID userId, UUID organisationId,
                                                       Pageable pageable) {
        access.requireMember(userId, organisationId);
        return PageResponse.of(bookingRepository.findUpcomingTeams(organisationId, today(), pageable),
                booking -> describe(booking, userId));
    }

    /** Loads a booking for a caller entitled to see it, used by the ICS and PDF endpoints. */
    @Transactional(readOnly = true)
    public Booking requireVisibleBooking(UUID userId, UUID bookingId) {
        Booking booking = require(bookingId);
        requireVisible(booking, userId);
        return booking;
    }

    // ------------------------------------------------------------------ waitlist

    @Transactional
    public void joinWaitlist(UUID userId, UUID slotId, int partySize) {
        OpportunitySlot slot = slotRepository.findById(slotId)
                .orElseThrow(() -> ApiException.notFound("Date"));
        if (!slot.isWaitlistEnabled()) {
            throw ApiException.conflict("waitlist.disabled", "There is no waiting list for this date");
        }
        if (slot.getSlotDate().isBefore(today())) {
            throw ApiException.conflict("booking.slot_past", "That date has already passed");
        }
        // Idempotent: joining twice is not an error. But a second call carrying a
        // different party size is someone changing how many people are coming, and
        // silently keeping the old number would tell them it worked when it did not.
        var existing = waitlistRepository.findBySlotIdAndUserId(slotId, userId);
        if (existing.isPresent()) {
            WaitlistEntry entry = existing.get();
            if (entry.getStatus() == WaitlistStatus.WAITING) {
                entry.setPartySize(Math.max(1, partySize));
            }
            return;
        }

        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account"));

        WaitlistEntry entry = new WaitlistEntry();
        entry.setSlot(slot);
        entry.setUser(user);
        entry.setPartySize(Math.max(1, partySize));
        entry.setStatus(WaitlistStatus.WAITING);
        waitlistRepository.save(entry);
    }

    @Transactional
    public void leaveWaitlist(UUID userId, UUID slotId) {
        waitlistRepository.findBySlotIdAndUserId(slotId, userId)
                .ifPresent(waitlistRepository::delete);
    }

    @Transactional(readOnly = true)
    public List<WaitlistEntry> listWaitlist(UUID userId, UUID slotId) {
        OpportunitySlot slot = slotRepository.findById(slotId)
                .orElseThrow(() -> ApiException.notFound("Date"));
        access.requireMember(userId, slot.getOpportunity().getOrganisation().getId());
        return waitlistRepository.findBySlotIdOrderByCreatedAtAsc(slotId);
    }

    /**
     * Offers the places a cancellation freed to the people who have been waiting longest.
     *
     * <p>Previously every waiting volunteer was notified and left to race for the place,
     * which is not a waiting list: it rewards whoever happens to be at their phone, and it
     * tells a hundred people about a place that only one of them can have. Instead the
     * freed capacity is offered in join order, one entry at a time, and only the volunteers
     * actually offered a place hear about it.
     *
     * <p>An offer holds a place open, so it has to expire — see
     * {@link #reclaimUnansweredWaitlistOffers()}.
     */
    private void promoteWaitlist(OpportunitySlot slot) {
        promoteWaitlist(slot, Set.of());
    }

    /**
     * @param passOver entries that must not be offered a place in this round — used when an
     *                 offer has just been reclaimed, so the place moves to the next person
     *                 rather than straight back to whoever ignored it. They keep their
     *                 position for the next place that frees up.
     */
    private void promoteWaitlist(OpportunitySlot slot, Set<UUID> passOver) {
        if (!slot.isWaitlistEnabled() || slot.getSlotDate().isBefore(today())) {
            return;
        }

        // Places already offered to somebody are not free to offer again.
        List<WaitlistEntry> outstanding = waitlistRepository
                .findBySlotIdAndStatusOrderByCreatedAtAsc(slot.getId(), WaitlistStatus.INVITED);
        int heldByOffers = outstanding.stream().mapToInt(WaitlistEntry::getPartySize).sum();

        int free = slot.getCapacity()
                - bookingRepository.sumAcceptedPartySize(slot.getId())
                - heldByOffers;
        if (free <= 0) {
            return;
        }

        for (WaitlistEntry entry : waitlistRepository
                .findBySlotIdAndStatusOrderByCreatedAtAsc(slot.getId(), WaitlistStatus.WAITING)) {
            if (passOver.contains(entry.getId())) {
                continue;
            }
            if (entry.getPartySize() > free) {
                // Skip a party too large for what is left and keep looking: a group of six
                // should not block a solo volunteer from taking the one remaining place.
                continue;
            }

            entry.setStatus(WaitlistStatus.INVITED);
            entry.setInvitedAt(Instant.now(clock));
            entry.setNotifiedAt(Instant.now(clock));
            free -= entry.getPartySize();

            notifications.dispatch(new NotificationDispatcher.Request(
                    entry.getUser().getId(), NotificationType.WAITLIST_SPACE_AVAILABLE,
                    "A place is yours if you want it",
                    "A place has opened up on " + slot.getOpportunity().getTitle() + " on "
                            + slot.getSlotDate() + ". It is held for you for "
                            + properties.waitlist().offerTtlHours() + " hours.",
                    "/opportunities/" + slot.getOpportunity().getId(), "SLOT", slot.getId()));

            if (free == 0) {
                break;
            }
        }
    }

    /**
     * Takes up a place offered from the waiting list.
     *
     * <p>Deliberately routed through {@link #request}, so an offer is a shortcut to the front
     * of the queue and nothing more: the notice period, group size, capacity and duplicate
     * rules all still apply.
     */
    @Transactional
    public BookingResponse claimWaitlistOffer(UUID userId, UUID slotId) {
        WaitlistEntry entry = waitlistRepository.findBySlotIdAndUserId(slotId, userId)
                .orElseThrow(() -> ApiException.notFound("Waiting list place"));

        if (entry.getStatus() != WaitlistStatus.INVITED) {
            throw ApiException.conflict("waitlist.not_invited",
                    "You have not been offered a place on this date");
        }

        Instant expiresAt = entry.getInvitedAt()
                .plus(Duration.ofHours(properties.waitlist().offerTtlHours()));
        if (Instant.now(clock).isAfter(expiresAt)) {
            throw ApiException.conflict("waitlist.offer_expired",
                    "That offer has expired and the place has been passed on");
        }

        OpportunitySlot slot = entry.getSlot();
        BookingResponse booking = request(userId, new BookingRequest(
                slot.getOpportunity().getId(), slotId, entry.getPartySize(), null, null,
                "Taking up a place offered from the waiting list"));

        entry.setStatus(WaitlistStatus.CONVERTED);
        return booking;
    }

    /**
     * Reclaims offers nobody answered and passes the place to the next person waiting.
     *
     * <p>Without this one unresponsive volunteer holds a place until the date passes, and
     * everybody behind them waits for nothing.
     */
    @Scheduled(cron = "${giveday.waitlist.reclaim-cron}")
    @Transactional
    public void reclaimUnansweredWaitlistOffers() {
        Instant cutoff = Instant.now(clock)
                .minus(Duration.ofHours(properties.waitlist().offerTtlHours()));

        List<WaitlistEntry> lapsed = waitlistRepository
                .findByStatusAndInvitedAtBefore(WaitlistStatus.INVITED, cutoff);

        Set<UUID> affectedSlots = new LinkedHashSet<>();
        Set<UUID> justReclaimed = new LinkedHashSet<>();
        for (WaitlistEntry entry : lapsed) {
            // Back to waiting rather than removed: they keep their place in the queue and
            // may be offered the next place that frees up.
            entry.setStatus(WaitlistStatus.WAITING);
            entry.setInvitedAt(null);
            affectedSlots.add(entry.getSlot().getId());
            justReclaimed.add(entry.getId());
        }

        // Re-offer inside the same transaction, so a reclaimed place is passed on at once —
        // but not back to the person who just let it lapse, or the queue behind them would
        // never move.
        affectedSlots.forEach(slotId ->
                slotRepository.findById(slotId).ifPresent(slot -> promoteWaitlist(slot, justReclaimed)));
    }

    // ------------------------------------------------------------------ internals

    private BookingResponse describe(Booking booking, UUID viewerId) {
        int booked = bookingRepository.sumAcceptedPartySize(booking.getSlot().getId());
        boolean isOrganiser = booking.getOrganiser().getId().equals(viewerId);
        boolean isOrganisation = access.isMember(viewerId,
                booking.getOpportunity().getOrganisation().getId());
        return mapper.toResponse(booking, booked, today(), isOrganiser, isOrganisation);
    }

    private void requireOrganiser(Booking booking, UUID userId) {
        if (!booking.getOrganiser().getId().equals(userId)) {
            throw ApiException.forbidden("This is not your booking");
        }
    }

    /** The organiser, any member of the owning organisation, or a platform admin. */
    private void requireVisible(Booking booking, UUID userId) {
        if (booking.getOrganiser().getId().equals(userId)) {
            return;
        }
        access.requireMember(userId, booking.getOpportunity().getOrganisation().getId());
    }

    private void notifyOrganisation(Booking booking, NotificationType type, String title, String body) {
        memberRepository.findByOrganisationIdAndStatus(
                        booking.getOpportunity().getOrganisation().getId(), MembershipStatus.ACTIVE)
                .forEach(member -> notifications.dispatch(new NotificationDispatcher.Request(
                        member.getUser().getId(), type, title, body,
                        "/org/" + booking.getOpportunity().getOrganisation().getId() + "/bookings",
                        "BOOKING", booking.getId())));
    }

    /** Collision is vanishingly unlikely, but the reference is unique in the database. */
    private String generateReference() {
        for (int attempt = 0; attempt < 10; attempt++) {
            StringBuilder reference = new StringBuilder("GD-");
            for (int i = 0; i < 8; i++) {
                reference.append(REFERENCE_ALPHABET.charAt(RANDOM.nextInt(REFERENCE_ALPHABET.length())));
            }
            String candidate = reference.toString();
            if (!bookingRepository.existsByReference(candidate)) {
                return candidate;
            }
        }
        log.error("Could not generate a unique booking reference after 10 attempts");
        throw new IllegalStateException("Unable to generate a booking reference");
    }

    private Booking require(UUID bookingId) {
        return bookingRepository.findById(bookingId)
                .orElseThrow(() -> ApiException.notFound("Booking"));
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private LocalDate today() {
        return LocalDate.ofInstant(Instant.now(clock), UK);
    }
}
