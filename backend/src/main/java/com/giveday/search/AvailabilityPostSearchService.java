package com.giveday.search;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.AvailabilityPost;
import com.giveday.domain.AvailabilityPostSkill;
import com.giveday.dto.AvailabilityPostCardResponse;
import com.giveday.dto.AvailabilityPostSearchResponse;
import com.giveday.dto.PageResponse;
import com.giveday.mapper.AvailabilityPostMapper;
import com.giveday.repository.AvailabilityPostRepository;
import com.giveday.repository.AvailabilityPostSkillRepository;
import com.giveday.service.OrganisationAccess;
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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Volunteer availability discovery for organisations.
 *
 * <p>Only a member of a verified organisation may call this, and only approved, unexpired
 * posts are ever returned — enforced by the caller ({@code AvailabilityPostService}'s
 * controller) checking membership and verification before this runs, and by the query
 * itself always filtering to {@code APPROVED} and unexpired rows.
 */
@Service
public class AvailabilityPostSearchService {

    private static final ZoneId UK = ZoneId.of("Europe/London");

    private final EntityManager entityManager;
    private final AvailabilityPostRepository postRepository;
    private final AvailabilityPostSkillRepository skillRepository;
    private final UkLocationGazetteer gazetteer;
    private final AvailabilityPostMapper mapper;
    private final OrganisationAccess access;
    private final GiveDayProperties properties;
    private final Clock clock;

    public AvailabilityPostSearchService(EntityManager entityManager,
                                         AvailabilityPostRepository postRepository,
                                         AvailabilityPostSkillRepository skillRepository,
                                         UkLocationGazetteer gazetteer,
                                         AvailabilityPostMapper mapper,
                                         OrganisationAccess access,
                                         GiveDayProperties properties,
                                         Clock clock) {
        this.entityManager = entityManager;
        this.postRepository = postRepository;
        this.skillRepository = skillRepository;
        this.gazetteer = gazetteer;
        this.mapper = mapper;
        this.access = access;
        this.properties = properties;
        this.clock = clock;
    }

    private record Match(UUID id, Double distanceKm) {
    }

    @Transactional(readOnly = true)
    public AvailabilityPostSearchResponse search(UUID viewerId, UUID organisationId,
                                                 AvailabilityPostSearchCriteria criteria,
                                                 int page, int pageSize) {
        access.requireMember(viewerId, organisationId);
        access.requireVerified(organisationId);

        Resolved resolved = resolveLocation(criteria);
        AvailabilityPostSearchCriteria effective = resolved.criteria();

        int size = clampPageSize(pageSize);
        // Report the page actually served, not the one asked for - see the same note in
        // OpportunitySearchService.
        int effectivePage = Math.max(0, page);
        int offset = effectivePage * size;

        boolean useDistance = effective.hasCoordinates();
        AvailabilityPostSearchQueryBuilder builder =
                new AvailabilityPostSearchQueryBuilder(effective, today(), useDistance);

        long total = count(builder);
        List<Match> matches = total == 0 ? List.of() : runSearch(builder, offset, size);

        List<AvailabilityPostCardResponse> cards = buildCards(matches);
        PageResponse<AvailabilityPostCardResponse> results = PageResponse.of(cards, effectivePage, size, total);

        return new AvailabilityPostSearchResponse(results, resolved.location(), resolved.unresolved());
    }

    // ------------------------------------------------------------------ query execution

    @SuppressWarnings("unchecked")
    private List<Match> runSearch(AvailabilityPostSearchQueryBuilder builder, int offset, int limit) {
        Query query = entityManager.createNativeQuery(builder.selectSql());
        builder.parameters().forEach(query::setParameter);
        query.setFirstResult(offset);
        query.setMaxResults(limit);

        List<Object[]> rows = query.getResultList();
        List<Match> matches = new ArrayList<>(rows.size());
        for (Object[] row : rows) {
            UUID id = toUuid(row[0]);
            Double distance = row[1] == null ? null : ((Number) row[1]).doubleValue();
            matches.add(new Match(id, distance));
        }
        return matches;
    }

    private long count(AvailabilityPostSearchQueryBuilder builder) {
        Query query = entityManager.createNativeQuery(builder.countSql());
        builder.parameters().forEach(query::setParameter);
        Object result = query.getSingleResult();
        return ((Number) result).longValue();
    }

    private UUID toUuid(Object value) {
        return value instanceof UUID uuid ? uuid : UUID.fromString(value.toString());
    }

    // ------------------------------------------------------------------ card assembly

    private List<AvailabilityPostCardResponse> buildCards(List<Match> matches) {
        if (matches.isEmpty()) {
            return List.of();
        }
        List<UUID> ids = matches.stream().map(Match::id).toList();

        Map<UUID, AvailabilityPost> posts = postRepository.findDetailByIds(ids).stream()
                .collect(Collectors.toMap(AvailabilityPost::getId, post -> post, (a, b) -> a, LinkedHashMap::new));
        Map<UUID, List<String>> skillsByPost = skillRepository.findByAvailabilityPostIdIn(ids).stream()
                .collect(Collectors.groupingBy(skill -> skill.getAvailabilityPost().getId(),
                        Collectors.mapping(AvailabilityPostSkill::getSkill, Collectors.toList())));

        List<AvailabilityPostCardResponse> cards = new ArrayList<>(matches.size());
        for (Match match : matches) {
            AvailabilityPost post = posts.get(match.id());
            if (post == null) {
                continue;
            }
            cards.add(mapper.toCard(post, skillsByPost.getOrDefault(post.getId(), List.of()),
                    roundDistance(match.distanceKm())));
        }
        return cards;
    }

    // ------------------------------------------------------------------ location

    private record Resolved(AvailabilityPostSearchCriteria criteria,
                            AvailabilityPostSearchResponse.ResolvedLocation location,
                            boolean unresolved) {
    }

    private Resolved resolveLocation(AvailabilityPostSearchCriteria criteria) {
        int radius = criteria.radiusKm() == null
                ? properties.search().defaultRadiusKm() : criteria.radiusKm();

        if (criteria.hasCoordinates()) {
            return new Resolved(withRadius(criteria, radius),
                    new AvailabilityPostSearchResponse.ResolvedLocation("Selected location",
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
        AvailabilityPostSearchCriteria centred = new AvailabilityPostSearchCriteria(
                criteria.textQuery(), criteria.location(),
                BigDecimal.valueOf(place.latitude()), BigDecimal.valueOf(place.longitude()), radius,
                criteria.dateFrom(), criteria.dateTo(), criteria.weekdays(),
                criteria.minVolunteers(), criteria.maxVolunteers(),
                criteria.activityTypeIds(), criteria.causeTypeIds(), criteria.skills(),
                criteria.budgetPreference(), criteria.environmentPreference(), criteria.physicalPreference(),
                criteria.earliestStartBefore(), criteria.latestFinishAfter(), criteria.postType(),
                criteria.sort());

        return new Resolved(centred,
                new AvailabilityPostSearchResponse.ResolvedLocation(place.name(),
                        place.latitude(), place.longitude(), radius),
                false);
    }

    private AvailabilityPostSearchCriteria withRadius(AvailabilityPostSearchCriteria criteria, int radius) {
        if (criteria.radiusKm() != null) {
            return criteria;
        }
        return new AvailabilityPostSearchCriteria(
                criteria.textQuery(), criteria.location(), criteria.latitude(), criteria.longitude(), radius,
                criteria.dateFrom(), criteria.dateTo(), criteria.weekdays(),
                criteria.minVolunteers(), criteria.maxVolunteers(),
                criteria.activityTypeIds(), criteria.causeTypeIds(), criteria.skills(),
                criteria.budgetPreference(), criteria.environmentPreference(), criteria.physicalPreference(),
                criteria.earliestStartBefore(), criteria.latestFinishAfter(), criteria.postType(),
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
