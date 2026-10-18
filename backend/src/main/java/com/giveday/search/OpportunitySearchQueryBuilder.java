package com.giveday.search;

import com.giveday.domain.CostFilter;
import com.giveday.domain.EnvironmentType;
import com.giveday.domain.TimeOfDay;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Builds the SQL for opportunity search.
 *
 * <p>Every fragment below is a compile-time constant and every user value is bound as a
 * named parameter — nothing a caller supplies is ever concatenated into the statement.
 *
 * <p>The query joins real {@code opportunity_slot} rows rather than any opportunity-level
 * date range, because "is there actually something on the 14th with room for three of us"
 * is the question this product exists to answer.
 */
final class OpportunitySearchQueryBuilder {

    /** Remaining places on a slot: capacity minus the accepted bookings against it. */
    private static final String REMAINING_CAPACITY = """
            (s.capacity - coalesce((
                select sum(b.party_size) from booking b
                where b.slot_id = s.id and b.status = 'ACCEPTED'), 0))""";

    /** Haversine distance in kilometres from the search centre to the opportunity. */
    private static final String DISTANCE_KM = """
            (6371.0088 * 2 * asin(sqrt(
                power(sin(radians(o.latitude - :centreLat) / 2), 2)
                + cos(radians(:centreLat)) * cos(radians(o.latitude))
                * power(sin(radians(o.longitude - :centreLng) / 2), 2))))""";

    /**
     * Text-match quality, against the same GIN-indexed vector the filter uses.
     *
     * <p>{@code ts_rank_cd} rather than {@code ts_rank}: it accounts for how close the
     * matched terms are to one another, so "beach clean" prefers a listing about cleaning
     * a beach over one that mentions a beach in one paragraph and cleaning in another.
     * That is what a reader means by a better match.
     */
    private static final String RELEVANCE_RANK = """
            ts_rank_cd(to_tsvector('english', coalesce(o.search_text, '')),
                       plainto_tsquery('english', :textQuery))""";

    private final StringBuilder where = new StringBuilder();
    private final Map<String, Object> parameters = new LinkedHashMap<>();
    private final OpportunitySearchCriteria criteria;
    private final LocalDate today;
    private final boolean useDistance;

    private final UUID organisationId;

    OpportunitySearchQueryBuilder(OpportunitySearchCriteria criteria, LocalDate today, boolean useDistance) {
        this(criteria, today, useDistance, null);
    }

    /**
     * @param organisationId when given, restricts results to that organisation — used by
     *                       the public organisation profile.
     */
    OpportunitySearchQueryBuilder(OpportunitySearchCriteria criteria, LocalDate today,
                                  boolean useDistance, UUID organisationId) {
        this.criteria = criteria;
        this.today = today;
        this.useDistance = useDistance;
        this.organisationId = organisationId;
        build();
    }

    Map<String, Object> parameters() {
        return parameters;
    }

    boolean usesDistance() {
        return useDistance;
    }

    /** Selects one row per opportunity with its next matching date and distance. */
    String selectSql() {
        String distance = useDistance ? DISTANCE_KM : "cast(null as double precision)";
        String relevance = hasTextQuery() ? "max(" + RELEVANCE_RANK + ")"
                : "cast(null as double precision)";
        return "select o.id as id, min(s.slot_date) as next_date, "
                + distance + " as distance_km, "
                + relevance + " as relevance, "
                + "max(o.published_at) as published_at, "
                + "max(o.rating_average) as rating_average, max(o.rating_count) as rating_count "
                + "from opportunity o "
                + "join organisation org on org.id = o.organisation_id "
                + "join opportunity_slot s on s.opportunity_id = o.id "
                + where
                + " group by o.id"
                + (useDistance ? ", o.latitude, o.longitude" : "")
                + " order by " + orderBy();
    }

    String countSql() {
        return "select count(distinct o.id) "
                + "from opportunity o "
                + "join organisation org on org.id = o.organisation_id "
                + "join opportunity_slot s on s.opportunity_id = o.id "
                + where;
    }

    /**
     * How results are ordered, including the case the product actually cares about: a text
     * query <em>and</em> a location, which is what "gardening near Manchester" is.
     *
     * <p>The rule is <b>filter by distance, then order by relevance</b>. The radius has
     * already excluded anything too far away, so every remaining result is somewhere the
     * volunteer is willing to travel; among those the question is which best matches what
     * they asked for. Distance breaks ties, so two equally good matches put the nearer one
     * first.
     *
     * <p>The alternative considered and rejected was a blended score, say
     * {@code rank / (1 + km)}. It is tempting but not defensible: the weighting would be
     * arbitrary, it cannot be explained to a volunteer, and it lets an irrelevant
     * opportunity round the corner beat a relevant one twenty minutes away. A rule someone
     * can predict is worth more here than a cleverer one they cannot.
     */
    private String orderBy() {
        String relevanceFirst = "relevance desc nulls last"
                + (useDistance ? ", distance_km asc nulls last" : "")
                + ", next_date asc, o.id asc";

        return switch (criteria.effectiveSort()) {
            case DISTANCE -> useDistance ? "distance_km asc nulls last, next_date asc" : "next_date asc";
            case NEWEST -> "published_at desc nulls last, next_date asc";
            case RATING -> "rating_average desc nulls last, rating_count desc, next_date asc";
            case RELEVANCE -> relevanceFirst;
            case SOONEST -> "next_date asc, o.id asc";
        };
    }

    private boolean hasTextQuery() {
        return !isBlank(criteria.textQuery());
    }

    // ------------------------------------------------------------------ predicates

    private void build() {
        // Only approved listings from verified organisations are ever publicly searchable.
        where.append("where o.moderation_status = 'APPROVED' and org.status = 'VERIFIED' ");
        // A date filter always runs against genuinely bookable, future slots.
        where.append("and s.status = 'OPEN' and s.slot_date >= :today ");
        parameters.put("today", today);

        appendText();
        appendLocation();
        appendDates();
        appendTimes();
        appendDuration();
        appendGroupSize();
        appendReferenceFilters();
        appendCost();
        appendFlags();
        appendSkills();
        appendCapacityAndNotice();

        if (organisationId != null) {
            where.append("and o.organisation_id = :organisationId ");
            parameters.put("organisationId", organisationId);
        }
    }

    private void appendText() {
        if (isBlank(criteria.textQuery())) {
            return;
        }
        // plainto_tsquery treats arbitrary input as a literal phrase, so a user cannot
        // inject query operators.
        where.append("and to_tsvector('english', coalesce(o.search_text, '')) "
                + "@@ plainto_tsquery('english', :textQuery) ");
        parameters.put("textQuery", criteria.textQuery().trim());
    }

    private void appendLocation() {
        Boolean remote = criteria.remote();
        if (Boolean.TRUE.equals(remote)) {
            where.append("and o.remote = true ");
            return;
        }
        if (Boolean.FALSE.equals(remote)) {
            where.append("and o.remote = false ");
        }

        if (criteria.viewport() != null) {
            // "Search this area" is a plain indexed range comparison on the viewport.
            where.append("and o.remote = false and o.latitude between :minLat and :maxLat "
                    + "and o.longitude between :minLng and :maxLng ");
            parameters.put("minLat", criteria.viewport().minLatitude());
            parameters.put("maxLat", criteria.viewport().maxLatitude());
            parameters.put("minLng", criteria.viewport().minLongitude());
            parameters.put("maxLng", criteria.viewport().maxLongitude());
            return;
        }

        if (!useDistance) {
            return;
        }
        double lat = criteria.latitude().doubleValue();
        double lng = criteria.longitude().doubleValue();
        int radius = criteria.radiusKm() == null ? 25 : criteria.radiusKm();
        GeoDistance.BoundingBox box = GeoDistance.boundingBox(lat, lng, radius);

        // The bounding box is an indexed pre-filter; the exact Haversine distance then
        // trims the corners. A remote opportunity has no location, so it is never excluded
        // by distance unless the caller asked to exclude remote entirely.
        where.append("and (o.remote = true or (")
                .append("o.latitude between :minLat and :maxLat ")
                .append("and o.longitude between :minLng and :maxLng ")
                .append("and ").append(DISTANCE_KM).append(" <= :radiusKm")
                .append(")) ");
        parameters.put("minLat", box.minLatitude());
        parameters.put("maxLat", box.maxLatitude());
        parameters.put("minLng", box.minLongitude());
        parameters.put("maxLng", box.maxLongitude());
        parameters.put("centreLat", lat);
        parameters.put("centreLng", lng);
        parameters.put("radiusKm", (double) radius);
    }

    private void appendDates() {
        if (criteria.dateFrom() != null) {
            where.append("and s.slot_date >= :dateFrom ");
            parameters.put("dateFrom", criteria.dateFrom());
        }
        if (criteria.dateTo() != null) {
            where.append("and s.slot_date <= :dateTo ");
            parameters.put("dateTo", criteria.dateTo());
        }
    }

    private void appendTimes() {
        if (isEmpty(criteria.timesOfDay())) {
            return;
        }
        List<String> clauses = new ArrayList<>();
        for (TimeOfDay time : criteria.timesOfDay()) {
            clauses.add(switch (time) {
                case MORNING -> "s.start_time < time '12:00'";
                case AFTERNOON -> "(s.start_time >= time '12:00' and s.start_time < time '17:00')";
                case EVENING -> "s.start_time >= time '17:00'";
                // A full day is about length, not start time.
                case FULL_DAY -> "(s.end_time - s.start_time) >= interval '6 hours'";
            });
        }
        where.append("and (").append(String.join(" or ", clauses)).append(") ");
    }

    private void appendDuration() {
        if (criteria.minDurationMinutes() != null) {
            where.append("and extract(epoch from (s.end_time - s.start_time)) / 60 >= :minDuration ");
            parameters.put("minDuration", criteria.minDurationMinutes());
        }
        if (criteria.maxDurationMinutes() != null) {
            where.append("and extract(epoch from (s.end_time - s.start_time)) / 60 <= :maxDuration ");
            parameters.put("maxDuration", criteria.maxDurationMinutes());
        }
    }

    private void appendGroupSize() {
        Integer groupSize = criteria.groupSize();
        if (groupSize == null) {
            return;
        }
        // A team of three must not be shown an opportunity that only takes one person.
        where.append("and o.min_group_size <= :groupSize and o.max_group_size >= :groupSize ");
        parameters.put("groupSize", groupSize);
    }

    private void appendReferenceFilters() {
        if (!isEmpty(criteria.activityTypeIds())) {
            where.append("and exists (select 1 from opportunity_activity_type oat "
                    + "where oat.opportunity_id = o.id and oat.activity_type_id in (:activityTypeIds)) ");
            parameters.put("activityTypeIds", criteria.activityTypeIds());
        }
        if (!isEmpty(criteria.causeTypeIds())) {
            where.append("and exists (select 1 from opportunity_cause_type oct "
                    + "where oct.opportunity_id = o.id and oct.cause_type_id in (:causeTypeIds)) ");
            parameters.put("causeTypeIds", criteria.causeTypeIds());
        }
        if (!isEmpty(criteria.environments())) {
            where.append("and o.environment in (:environments) ");
            parameters.put("environments", criteria.environments().stream()
                    .map(EnvironmentType::name).toList());
        }
        if (!isEmpty(criteria.physicalLevels())) {
            where.append("and o.physical_level_code in (:physicalLevels) ");
            parameters.put("physicalLevels", criteria.physicalLevels());
        }
    }

    private void appendCost() {
        if (isEmpty(criteria.costs())) {
            return;
        }
        List<String> costTypes = new ArrayList<>();
        for (CostFilter cost : criteria.costs()) {
            switch (cost) {
                case FREE -> costTypes.add("FREE");
                case OPTIONAL_DONATION -> costTypes.add("OPTIONAL_DONATION");
                // "Paid" covers every cost type that means money changes hands.
                case PAID -> costTypes.addAll(List.of("PER_PERSON", "PER_GROUP", "OTHER"));
            }
        }
        where.append("and o.cost_type in (:costTypes) ");
        parameters.put("costTypes", costTypes);
    }

    private void appendFlags() {
        appendBooleanFlag("corporate_friendly", criteria.corporateFriendly(), "corporateFriendly");
        appendBooleanFlag("wheelchair_accessible", criteria.wheelchairAccessible(), "wheelchairAccessible");
        appendBooleanFlag("dbs_required", criteria.dbsRequired(), "dbsRequired");
        appendBooleanFlag("training_required", criteria.trainingRequired(), "trainingRequired");
        appendBooleanFlag("parking_available", criteria.parking(), "parking");
        appendBooleanFlag("public_transport_nearby", criteria.publicTransport(), "publicTransport");

        if (criteria.maxMinimumAge() != null) {
            // "I am 16" means: show me anything whose minimum age is 16 or lower.
            where.append("and o.minimum_age <= :maxMinimumAge ");
            parameters.put("maxMinimumAge", criteria.maxMinimumAge());
        }
    }

    private void appendBooleanFlag(String column, Boolean value, String parameterName) {
        if (value == null) {
            return;
        }
        where.append("and o.").append(column).append(" = :").append(parameterName).append(' ');
        parameters.put(parameterName, value);
    }

    private void appendSkills() {
        if (criteria.skills() == null || criteria.skills().isEmpty()) {
            return;
        }
        where.append("and exists (select 1 from opportunity_skill osk "
                + "where osk.opportunity_id = o.id and lower(osk.skill) in (:skills)) ");
        parameters.put("skills", criteria.skills().stream()
                .map(skill -> skill.toLowerCase(java.util.Locale.ROOT).trim())
                .filter(skill -> !skill.isEmpty())
                .toList());
    }

    private void appendCapacityAndNotice() {
        if (Boolean.TRUE.equals(criteria.hasSpaces())) {
            int required = criteria.groupSize() == null ? 1 : criteria.groupSize();
            where.append("and ").append(REMAINING_CAPACITY).append(" >= :requiredPlaces ");
            parameters.put("requiredPlaces", required);
        }
        if (Boolean.TRUE.equals(criteria.noticeCompatible())) {
            // The organisation needs this many days' warning, so anything sooner is not
            // actually bookable today.
            where.append("and (s.slot_date - :today) >= o.min_notice_days ");
        }
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private boolean isEmpty(java.util.Collection<?> values) {
        return values == null || values.isEmpty();
    }
}
