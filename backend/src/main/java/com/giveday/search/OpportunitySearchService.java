package com.giveday.search;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunityImage;
import com.giveday.domain.OpportunitySlot;
import com.giveday.dto.OpportunityCardResponse;
import com.giveday.dto.OpportunityMapPinResponse;
import com.giveday.dto.OpportunitySearchResponse;
import com.giveday.dto.OpportunitySlotResponse;
import com.giveday.dto.PageResponse;
import com.giveday.mapper.OpportunityMapper;
import com.giveday.repository.FavouriteOpportunityRepository;
import com.giveday.repository.OpportunityImageRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.security.CurrentUser;
import com.giveday.service.ReferenceDataService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Opportunity discovery.
 *
 * <p>Runs the structured filter query, then loads everything the result cards need in a
 * small fixed number of batched queries rather than one query per card.
 */
@Service
public class OpportunitySearchService {

    private static final ZoneId UK = ZoneId.of("Europe/London");

    private final EntityManager entityManager;
    private final OpportunityRepository opportunityRepository;
    private final OpportunitySlotRepository slotRepository;
    private final OpportunityImageRepository imageRepository;
    private final FavouriteOpportunityRepository favouriteRepository;
    private final UkLocationGazetteer gazetteer;
    private final OpportunityMapper mapper;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;
    private final Clock clock;

    public OpportunitySearchService(EntityManager entityManager,
                                    OpportunityRepository opportunityRepository,
                                    OpportunitySlotRepository slotRepository,
                                    OpportunityImageRepository imageRepository,
                                    FavouriteOpportunityRepository favouriteRepository,
                                    UkLocationGazetteer gazetteer,
                                    OpportunityMapper mapper,
                                    CurrentUser currentUser,
                                    GiveDayProperties properties,
                                    Clock clock) {
        this.entityManager = entityManager;
        this.opportunityRepository = opportunityRepository;
        this.slotRepository = slotRepository;
        this.imageRepository = imageRepository;
        this.favouriteRepository = favouriteRepository;
        this.gazetteer = gazetteer;
        this.mapper = mapper;
        this.currentUser = currentUser;
        this.properties = properties;
        this.clock = clock;
    }

    /** One matched opportunity id with the values the ordering was based on. */
    private record Match(UUID id, LocalDate nextDate, Double distanceKm) {
    }

    @Transactional(readOnly = true)
    public OpportunitySearchResponse search(OpportunitySearchCriteria criteria, int page, int pageSize) {
        Resolved resolved = resolveLocation(criteria);
        OpportunitySearchCriteria effective = resolved.criteria();

        int size = clampPageSize(pageSize);
        // Report the page actually served, not the one asked for: a client that renders
        // "page N of M" straight from the response would otherwise show a negative or
        // out-of-range page after the offset was clamped.
        int effectivePage = Math.max(0, page);
        int offset = effectivePage * size;

        boolean useDistance = effective.hasCoordinates() && effective.viewport() == null;
        OpportunitySearchQueryBuilder builder =
                new OpportunitySearchQueryBuilder(effective, today(), useDistance);

        long total = count(builder);
        List<Match> matches = total == 0 ? List.of() : runSearch(builder, offset, size);

        List<OpportunityCardResponse> cards = buildCards(matches, effective);
        PageResponse<OpportunityCardResponse> results = PageResponse.of(cards, effectivePage, size, total);

        return new OpportunitySearchResponse(results, resolved.location(), resolved.unresolved());
    }

    /** Lightweight pins for the map view. Uses the same filters as the list. */
    @Transactional(readOnly = true)
    public List<OpportunityMapPinResponse> mapPins(OpportunitySearchCriteria criteria, int limit) {
        Resolved resolved = resolveLocation(criteria);
        OpportunitySearchCriteria effective = resolved.criteria();

        boolean useDistance = effective.hasCoordinates() && effective.viewport() == null;
        OpportunitySearchQueryBuilder builder =
                new OpportunitySearchQueryBuilder(effective, today(), useDistance);

        int capped = Math.max(1, Math.min(limit, 500));
        List<Match> matches = runSearch(builder, 0, capped);
        if (matches.isEmpty()) {
            return List.of();
        }

        Map<UUID, Opportunity> byId = loadOpportunities(matches);
        return matches.stream()
                .map(match -> byId.get(match.id()))
                .filter(java.util.Objects::nonNull)
                .filter(opportunity -> opportunity.getLatitude() != null)
                .map(opportunity -> new OpportunityMapPinResponse(
                        opportunity.getId(),
                        opportunity.getTitle(),
                        opportunity.getOrganisation().getName(),
                        opportunity.getLatitude(),
                        opportunity.getLongitude(),
                        matches.stream().filter(m -> m.id().equals(opportunity.getId()))
                                .findFirst().map(Match::nextDate).orElse(null),
                        opportunity.getCostType()))
                .toList();
    }

    /**
     * The homepage strip. Must work against an entirely empty database, so it returns an
     * empty list rather than an error when there is nothing approved yet.
     */
    @Transactional(readOnly = true)
    public List<OpportunityCardResponse> featured(int limit) {
        OpportunitySearchCriteria criteria = new OpportunitySearchCriteria(
                null, null, null, null, null, null, null,
                null, null, null, null, null,
                null, null, null, null, null, null, null,
                null, null, null, null, null, null, null,
                true, null,
                OpportunitySearchCriteria.SortOrder.SOONEST);

        OpportunitySearchQueryBuilder builder =
                new OpportunitySearchQueryBuilder(criteria, today(), false);
        List<Match> matches = runSearch(builder, 0, Math.max(1, Math.min(limit, 24)));
        return buildCards(matches, criteria);
    }

    /**
     * The live opportunities of one organisation, for its public profile.
     *
     * <p>Applies exactly the same visibility rules as search: approved listings belonging
     * to a verified organisation, with a real upcoming date.
     */
    @Transactional(readOnly = true)
    public PageResponse<OpportunityCardResponse> publicListForOrganisation(UUID organisationId,
                                                                           int page, int pageSize) {
        int size = clampPageSize(pageSize);
        OpportunitySearchCriteria criteria = new OpportunitySearchCriteria(
                null, null, null, null, null, null, null,
                null, null, null, null, null,
                null, null, null, null, null, null, null,
                null, null, null, null, null, null, null,
                null, null, OpportunitySearchCriteria.SortOrder.SOONEST);

        OpportunitySearchQueryBuilder builder =
                new OpportunitySearchQueryBuilder(criteria, today(), false, organisationId);

        long total = count(builder);
        int effectivePage = Math.max(0, page);
        List<Match> matches = total == 0 ? List.of()
                : runSearch(builder, effectivePage * size, size);
        return PageResponse.of(buildCards(matches, criteria), effectivePage, size, total);
    }

    // ------------------------------------------------------------------ query execution

    @SuppressWarnings("unchecked")
    private List<Match> runSearch(OpportunitySearchQueryBuilder builder, int offset, int limit) {
        Query query = entityManager.createNativeQuery(builder.selectSql());
        builder.parameters().forEach(query::setParameter);
        query.setFirstResult(offset);
        query.setMaxResults(limit);

        List<Object[]> rows = query.getResultList();
        List<Match> matches = new ArrayList<>(rows.size());
        for (Object[] row : rows) {
            UUID id = toUuid(row[0]);
            LocalDate nextDate = row[1] == null ? null : ((java.sql.Date) row[1]).toLocalDate();
            Double distance = row[2] == null ? null : ((Number) row[2]).doubleValue();
            matches.add(new Match(id, nextDate, distance));
        }
        return matches;
    }

    private long count(OpportunitySearchQueryBuilder builder) {
        Query query = entityManager.createNativeQuery(builder.countSql());
        builder.parameters().forEach(query::setParameter);
        Object result = query.getSingleResult();
        return ((Number) result).longValue();
    }

    private UUID toUuid(Object value) {
        return value instanceof UUID uuid ? uuid : UUID.fromString(value.toString());
    }

    // ------------------------------------------------------------------ card assembly

    private List<OpportunityCardResponse> buildCards(List<Match> matches,
                                                     OpportunitySearchCriteria criteria) {
        if (matches.isEmpty()) {
            return List.of();
        }
        List<UUID> ids = matches.stream().map(Match::id).toList();

        Map<UUID, Opportunity> opportunities = loadOpportunities(matches);
        Map<UUID, UUID> primaryImages = loadPrimaryImages(ids);
        Map<UUID, List<OpportunitySlot>> upcomingSlots = loadUpcomingSlots(ids);
        Map<UUID, Integer> bookedBySlot = loadBookedCapacity(upcomingSlots);
        Set<UUID> favourited = loadFavourites(ids);

        LocalDate today = today();
        List<OpportunityCardResponse> cards = new ArrayList<>(matches.size());

        for (Match match : matches) {
            Opportunity opportunity = opportunities.get(match.id());
            if (opportunity == null) {
                continue;
            }
            List<OpportunitySlot> slots = upcomingSlots.getOrDefault(match.id(), List.of());

            // The card shows the slot the search actually matched on where possible.
            OpportunitySlot next = slots.stream()
                    .filter(slot -> match.nextDate() == null || !slot.getSlotDate().isBefore(match.nextDate()))
                    .min(Comparator.comparing(OpportunitySlot::getSlotDate)
                            .thenComparing(OpportunitySlot::getStartTime))
                    .orElse(slots.isEmpty() ? null : slots.get(0));

            OpportunitySlotResponse nextSlot = next == null ? null
                    : mapper.toSlotResponse(next, bookedBySlot.getOrDefault(next.getId(), 0), today);

            cards.add(new OpportunityCardResponse(
                    opportunity.getId(),
                    opportunity.getTitle(),
                    opportunity.getSummary(),
                    mapper.toOrganisationSummary(opportunity.getOrganisation()),
                    primaryImages.get(opportunity.getId()),
                    opportunity.getActivityTypes().stream().map(ReferenceDataService::toDto).toList(),
                    opportunity.getCauseTypes().stream().map(ReferenceDataService::toDto).toList(),
                    opportunity.getCity(),
                    opportunity.getPostcode(),
                    opportunity.getLatitude(),
                    opportunity.getLongitude(),
                    opportunity.isRemote(),
                    roundDistance(match.distanceKm()),
                    nextSlot,
                    slots.size(),
                    opportunity.getMinGroupSize(),
                    opportunity.getMaxGroupSize(),
                    opportunity.getCostType(),
                    opportunity.getCostAmount(),
                    ReferenceDataService.toDto(opportunity.getPhysicalLevel()),
                    opportunity.getEnvironment(),
                    opportunity.isCorporateFriendly(),
                    opportunity.isWheelchairAccessible(),
                    opportunity.isDbsRequired(),
                    opportunity.getRatingAverage(),
                    opportunity.getRatingCount(),
                    favourited.contains(opportunity.getId())));
        }
        return cards;
    }

    private Map<UUID, Opportunity> loadOpportunities(List<Match> matches) {
        List<UUID> ids = matches.stream().map(Match::id).toList();
        return opportunityRepository.findDetailByIds(ids).stream()
                .collect(Collectors.toMap(Opportunity::getId, opportunity -> opportunity,
                        (a, b) -> a, LinkedHashMap::new));
    }

    private Map<UUID, UUID> loadPrimaryImages(List<UUID> ids) {
        Map<UUID, UUID> result = new HashMap<>();
        for (OpportunityImage image : imageRepository.findCardImages(ids)) {
            // findCardImages orders primary first, so the first hit per opportunity wins.
            result.putIfAbsent(image.getOpportunity().getId(), image.getMedia().getId());
        }
        return result;
    }

    private Map<UUID, List<OpportunitySlot>> loadUpcomingSlots(List<UUID> ids) {
        LocalDate today = today();
        Map<UUID, List<OpportunitySlot>> result = new HashMap<>();
        for (UUID id : ids) {
            result.put(id, slotRepository.findUpcomingOpen(id, today));
        }
        return result;
    }

    private Map<UUID, Integer> loadBookedCapacity(Map<UUID, List<OpportunitySlot>> slotsByOpportunity) {
        List<UUID> slotIds = slotsByOpportunity.values().stream()
                .flatMap(List::stream)
                .map(OpportunitySlot::getId)
                .toList();
        if (slotIds.isEmpty()) {
            return Map.of();
        }
        return slotRepository.findBookedCapacityBySlotIds(slotIds).stream()
                .collect(Collectors.toMap(row -> (UUID) row[0], row -> ((Number) row[1]).intValue()));
    }

    private Set<UUID> loadFavourites(List<UUID> ids) {
        return currentUser.findId()
                .map(userId -> Set.copyOf(favouriteRepository.findFavouritedIds(userId, ids)))
                .orElseGet(Set::of);
    }

    // ------------------------------------------------------------------ location

    private record Resolved(OpportunitySearchCriteria criteria,
                            OpportunitySearchResponse.ResolvedLocation location,
                            boolean unresolved) {
    }

    /**
     * Works out where the search is centred. Explicit coordinates win; otherwise the typed
     * location is looked up in the bundled gazetteer. If it cannot be resolved the search
     * still runs, just without a distance filter, so the user gets results rather than an
     * empty page.
     */
    private Resolved resolveLocation(OpportunitySearchCriteria criteria) {
        int radius = criteria.radiusKm() == null
                ? properties.search().defaultRadiusKm() : criteria.radiusKm();

        if (criteria.hasCoordinates()) {
            return new Resolved(withRadius(criteria, radius),
                    new OpportunitySearchResponse.ResolvedLocation("Selected location",
                            criteria.latitude().doubleValue(), criteria.longitude().doubleValue(), radius),
                    false);
        }
        if (criteria.location() == null || criteria.location().isBlank()) {
            return new Resolved(criteria, null, false);
        }

        Optional<UkLocationGazetteer.Resolved> found = gazetteer.resolve(criteria.location());
        if (found.isEmpty()) {
            return new Resolved(criteria, null, true);
        }

        UkLocationGazetteer.Resolved place = found.get();
        OpportunitySearchCriteria centred = new OpportunitySearchCriteria(
                criteria.textQuery(), criteria.location(),
                BigDecimal.valueOf(place.latitude()), BigDecimal.valueOf(place.longitude()),
                radius, criteria.viewport(), criteria.remote(),
                criteria.dateFrom(), criteria.dateTo(), criteria.timesOfDay(),
                criteria.minDurationMinutes(), criteria.maxDurationMinutes(),
                criteria.groupSize(), criteria.activityTypeIds(), criteria.causeTypeIds(),
                criteria.costs(), criteria.environments(), criteria.physicalLevels(), criteria.skills(),
                criteria.corporateFriendly(), criteria.wheelchairAccessible(), criteria.dbsRequired(),
                criteria.trainingRequired(), criteria.maxMinimumAge(), criteria.parking(),
                criteria.publicTransport(), criteria.hasSpaces(), criteria.noticeCompatible(),
                criteria.sort());

        return new Resolved(centred,
                new OpportunitySearchResponse.ResolvedLocation(place.name(),
                        place.latitude(), place.longitude(), radius),
                false);
    }

    private OpportunitySearchCriteria withRadius(OpportunitySearchCriteria criteria, int radius) {
        if (criteria.radiusKm() != null) {
            return criteria;
        }
        return new OpportunitySearchCriteria(
                criteria.textQuery(), criteria.location(), criteria.latitude(), criteria.longitude(),
                radius, criteria.viewport(), criteria.remote(),
                criteria.dateFrom(), criteria.dateTo(), criteria.timesOfDay(),
                criteria.minDurationMinutes(), criteria.maxDurationMinutes(),
                criteria.groupSize(), criteria.activityTypeIds(), criteria.causeTypeIds(),
                criteria.costs(), criteria.environments(), criteria.physicalLevels(), criteria.skills(),
                criteria.corporateFriendly(), criteria.wheelchairAccessible(), criteria.dbsRequired(),
                criteria.trainingRequired(), criteria.maxMinimumAge(), criteria.parking(),
                criteria.publicTransport(), criteria.hasSpaces(), criteria.noticeCompatible(),
                criteria.sort());
    }

    private Double roundDistance(Double distanceKm) {
        if (distanceKm == null) {
            return null;
        }
        return Math.round(distanceKm * 10.0) / 10.0;
    }

    private int clampPageSize(int requested) {
        int size = requested <= 0 ? properties.search().defaultPageSize() : requested;
        return Math.min(size, properties.search().maxPageSize());
    }

    private LocalDate today() {
        return LocalDate.ofInstant(Instant.now(clock), UK);
    }
}
