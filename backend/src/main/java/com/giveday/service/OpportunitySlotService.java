package com.giveday.service;

import com.giveday.domain.ModerationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.SlotStatus;
import com.giveday.dto.OpportunitySlotResponse;
import com.giveday.dto.SlotCreateRequest;
import com.giveday.dto.SlotGenerateRequest;
import com.giveday.dto.SlotGenerateResponse;
import com.giveday.dto.SlotUpdateRequest;
import com.giveday.mapper.OpportunityMapper;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.security.CurrentUser;
import com.giveday.support.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Managing the bookable dates of an opportunity.
 *
 * <p>Slots are materialised rows rather than a recurrence rule: the organisation describes
 * a pattern, the backend expands it once, and search then filters on real dates. That
 * keeps date queries simple and indexable, at the cost of a little storage.
 */
@Service
public class OpportunitySlotService {

    private static final ZoneId UK = ZoneId.of("Europe/London");

    /** Guards against a recurrence request that would generate an unreasonable number of rows. */
    private static final int MAX_GENERATED_SLOTS = 500;
    private static final int MAX_GENERATION_DAYS = 366;

    private final OpportunitySlotRepository slotRepository;
    private final OpportunityRepository opportunityRepository;
    private final BookingRepository bookingRepository;
    private final OrganisationAccess access;
    private final OpportunityMapper mapper;
    private final CurrentUser currentUser;
    private final Clock clock;

    public OpportunitySlotService(OpportunitySlotRepository slotRepository,
                                  OpportunityRepository opportunityRepository,
                                  BookingRepository bookingRepository,
                                  OrganisationAccess access,
                                  OpportunityMapper mapper,
                                  CurrentUser currentUser,
                                  Clock clock) {
        this.slotRepository = slotRepository;
        this.opportunityRepository = opportunityRepository;
        this.bookingRepository = bookingRepository;
        this.access = access;
        this.mapper = mapper;
        this.currentUser = currentUser;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<OpportunitySlotResponse> listPublic(UUID opportunityId, LocalDate from, LocalDate to) {
        Opportunity opportunity = opportunityRepository.findById(opportunityId)
                .orElseThrow(() -> ApiException.notFound("Opportunity"));
        if (!isVisible(opportunity)) {
            throw ApiException.notFound("Opportunity");
        }
        // Anonymous callers never see dates that have already passed.
        LocalDate effectiveFrom = (from == null || from.isBefore(today())) ? today() : from;
        return describe(slotRepository.findByOpportunityInRange(opportunityId, effectiveFrom, to));
    }

    @Transactional(readOnly = true)
    public List<OpportunitySlotResponse> listForOrganisation(UUID userId, UUID opportunityId) {
        Opportunity opportunity = requireOpportunity(opportunityId);
        access.requireMember(userId, opportunity.getOrganisation().getId());
        return describe(slotRepository.findByOpportunityIdOrderBySlotDateAscStartTimeAsc(opportunityId));
    }

    @Transactional(readOnly = true)
    public OpportunitySlotResponse get(UUID slotId) {
        OpportunitySlot slot = requireSlot(slotId);
        if (!isVisible(slot.getOpportunity()) && !isPrivileged(slot.getOpportunity())) {
            throw ApiException.notFound("Slot");
        }
        return describe(List.of(slot)).get(0);
    }

    @Transactional
    public OpportunitySlotResponse create(UUID userId, UUID opportunityId, SlotCreateRequest request) {
        Opportunity opportunity = requireOpportunity(opportunityId);
        access.requireMember(userId, opportunity.getOrganisation().getId());

        validateTimes(request.startTime(), request.endTime());
        validateCapacity(request.capacity(), request.minAttendance());
        validateNotPast(request.date());

        if (slotRepository.existsByOpportunityIdAndSlotDateAndStartTimeAndEndTime(
                opportunityId, request.date(), request.startTime(), request.endTime())) {
            throw ApiException.conflict("slot.duplicate", "That date and time already exists");
        }

        OpportunitySlot slot = new OpportunitySlot();
        slot.setOpportunity(opportunity);
        slot.setSlotDate(request.date());
        slot.setStartTime(request.startTime());
        slot.setEndTime(request.endTime());
        slot.setCapacity(request.capacity());
        slot.setMinAttendance(request.minAttendance());
        slot.setWaitlistEnabled(request.waitlistEnabled());
        slot.setNotes(request.notes());
        slot.setStatus(SlotStatus.OPEN);
        slotRepository.save(slot);

        return mapper.toSlotResponse(slot, 0, today());
    }

    /**
     * Expands a recurrence-style request into individual slots.
     *
     * <p>Dates that would duplicate an existing slot are skipped and counted, rather than
     * failing the whole request: re-running a generation to extend a season should be
     * harmless.
     */
    @Transactional
    public SlotGenerateResponse generate(UUID userId, UUID opportunityId, SlotGenerateRequest request) {
        Opportunity opportunity = requireOpportunity(opportunityId);
        access.requireMember(userId, opportunity.getOrganisation().getId());

        validateTimes(request.startTime(), request.endTime());
        validateCapacity(request.capacity(), request.minAttendance());

        if (request.endDate().isBefore(request.startDate())) {
            throw ApiException.unprocessable("slot.date_range",
                    "The end date cannot be before the start date");
        }
        long days = java.time.temporal.ChronoUnit.DAYS.between(request.startDate(), request.endDate()) + 1;
        if (days > MAX_GENERATION_DAYS) {
            throw ApiException.unprocessable("slot.range_too_long",
                    "Generate at most a year of dates at a time");
        }
        Set<Integer> weekdays = request.weekdays();
        if (weekdays.stream().anyMatch(day -> day < 1 || day > 7)) {
            throw ApiException.badRequest("slot.invalid_weekday",
                    "Weekdays must be between 1 (Monday) and 7 (Sunday)");
        }

        LocalDate today = today();
        List<OpportunitySlot> created = new ArrayList<>();
        int skipped = 0;

        for (LocalDate date = request.startDate();
             !date.isAfter(request.endDate());
             date = date.plusDays(1)) {

            if (!weekdays.contains(date.getDayOfWeek().getValue())) {
                continue;
            }
            if (date.isBefore(today)) {
                skipped++;
                continue;
            }
            if (slotRepository.existsByOpportunityIdAndSlotDateAndStartTimeAndEndTime(
                    opportunityId, date, request.startTime(), request.endTime())) {
                skipped++;
                continue;
            }
            if (created.size() >= MAX_GENERATED_SLOTS) {
                throw ApiException.unprocessable("slot.too_many",
                        "That pattern would create more than " + MAX_GENERATED_SLOTS
                                + " dates. Narrow the range and try again.");
            }

            OpportunitySlot slot = new OpportunitySlot();
            slot.setOpportunity(opportunity);
            slot.setSlotDate(date);
            slot.setStartTime(request.startTime());
            slot.setEndTime(request.endTime());
            slot.setCapacity(request.capacity());
            slot.setMinAttendance(request.minAttendance());
            slot.setWaitlistEnabled(request.waitlistEnabled());
            slot.setNotes(request.notes());
            slot.setStatus(SlotStatus.OPEN);
            created.add(slot);
        }

        slotRepository.saveAll(created);
        List<OpportunitySlotResponse> responses = created.stream()
                .map(slot -> mapper.toSlotResponse(slot, 0, today))
                .toList();
        return new SlotGenerateResponse(created.size(), skipped, responses);
    }

    @Transactional
    public OpportunitySlotResponse update(UUID userId, UUID slotId, SlotUpdateRequest request) {
        OpportunitySlot slot = requireSlot(slotId);
        access.requireMember(userId, slot.getOpportunity().getOrganisation().getId());

        validateTimes(request.startTime(), request.endTime());
        validateCapacity(request.capacity(), request.minAttendance());

        int booked = bookingRepository.sumAcceptedPartySize(slotId);
        if (request.capacity() < booked) {
            throw ApiException.conflict("slot.capacity_below_booked",
                    "There are already " + booked + " volunteers accepted on this date");
        }

        slot.setSlotDate(request.date());
        slot.setStartTime(request.startTime());
        slot.setEndTime(request.endTime());
        slot.setCapacity(request.capacity());
        slot.setMinAttendance(request.minAttendance());
        slot.setWaitlistEnabled(request.waitlistEnabled());
        slot.setNotes(request.notes());

        return mapper.toSlotResponse(slot, booked, today());
    }

    @Transactional
    public void delete(UUID userId, UUID slotId) {
        OpportunitySlot slot = requireSlot(slotId);
        access.requireMember(userId, slot.getOpportunity().getOrganisation().getId());

        int booked = bookingRepository.sumAcceptedPartySize(slotId);
        if (booked > 0) {
            throw ApiException.conflict("slot.has_bookings",
                    "Volunteers are booked on this date. Cancel it instead of deleting it.");
        }
        slotRepository.delete(slot);
    }

    @Transactional
    public OpportunitySlotResponse changeStatus(UUID userId, UUID slotId, SlotStatus status) {
        OpportunitySlot slot = requireSlot(slotId);
        access.requireMember(userId, slot.getOpportunity().getOrganisation().getId());
        slot.setStatus(status);
        return mapper.toSlotResponse(slot, bookingRepository.sumAcceptedPartySize(slotId), today());
    }

    // ------------------------------------------------------------------ internals

    private List<OpportunitySlotResponse> describe(List<OpportunitySlot> slots) {
        if (slots.isEmpty()) {
            return List.of();
        }
        List<UUID> slotIds = slots.stream().map(OpportunitySlot::getId).toList();
        Map<UUID, Integer> booked = slotRepository.findBookedCapacityBySlotIds(slotIds).stream()
                .collect(Collectors.toMap(row -> (UUID) row[0], row -> ((Number) row[1]).intValue()));

        LocalDate today = today();
        return slots.stream()
                .map(slot -> mapper.toSlotResponse(slot, booked.getOrDefault(slot.getId(), 0), today))
                .toList();
    }

    private void validateTimes(LocalTime start, LocalTime end) {
        if (!end.isAfter(start)) {
            throw ApiException.unprocessable("slot.time_order",
                    "The finish time must be after the start time");
        }
    }

    private void validateCapacity(int capacity, Integer minAttendance) {
        if (capacity < 1) {
            throw ApiException.unprocessable("slot.capacity", "Capacity must be at least one");
        }
        if (minAttendance != null && minAttendance > capacity) {
            throw ApiException.unprocessable("slot.min_attendance",
                    "The minimum attendance cannot be greater than the capacity");
        }
    }

    private void validateNotPast(LocalDate date) {
        if (date.isBefore(today())) {
            throw ApiException.unprocessable("slot.in_past", "That date has already passed");
        }
    }

    private boolean isVisible(Opportunity opportunity) {
        return opportunity.getModerationStatus() == ModerationStatus.APPROVED
                && opportunity.getOrganisation().getStatus() == OrganisationStatus.VERIFIED;
    }

    private boolean isPrivileged(Opportunity opportunity) {
        UUID viewer = currentUser.findId().orElse(null);
        return viewer != null && (currentUser.isPlatformAdmin()
                || access.isMember(viewer, opportunity.getOrganisation().getId()));
    }

    private Opportunity requireOpportunity(UUID opportunityId) {
        return opportunityRepository.findById(opportunityId)
                .orElseThrow(() -> ApiException.notFound("Opportunity"));
    }

    private OpportunitySlot requireSlot(UUID slotId) {
        return slotRepository.findById(slotId)
                .orElseThrow(() -> ApiException.notFound("Slot"));
    }

    private LocalDate today() {
        return LocalDate.ofInstant(Instant.now(clock), UK);
    }
}
