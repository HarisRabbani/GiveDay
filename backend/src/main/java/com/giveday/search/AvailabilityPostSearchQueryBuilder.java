package com.giveday.search;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Builds the SQL for availability post discovery.
 *
 * <p>Every fragment below is a compile-time constant and every user value is bound as a
 * named parameter — nothing a caller supplies is ever concatenated into the statement.
 *
 * <p>Unlike opportunity search there is no per-date slot to join against: a post covers a
 * date range with a set of weekdays, so one row in {@code availability_post} is one result.
 *
 * <p>The travel-radius rule is the interesting part. A volunteer who will travel further
 * than the organisation searched should still be found, so a post matches when the real
 * distance is within the <em>larger</em> of the search radius and the post's own travel
 * radius. The database caps a post's travel radius at 500km, so the bounding box
 * pre-filter is generously sized to {@code max(searchRadiusKm, 500)} — a superset that the
 * exact Haversine + per-row {@code greatest(...)} comparison then narrows precisely.
 */
final class AvailabilityPostSearchQueryBuilder {

    /** The largest travel radius the database allows; see {@code availability_post_radius_chk}. */
    private static final int MAX_TRAVEL_RADIUS_KM = 500;

    private static final String DISTANCE_KM = """
            (6371.0088 * 2 * asin(sqrt(
                power(sin(radians(p.latitude - :centreLat) / 2), 2)
                + cos(radians(:centreLat)) * cos(radians(p.latitude))
                * power(sin(radians(p.longitude - :centreLng) / 2), 2))))""";

    private final StringBuilder where = new StringBuilder();
    private final Map<String, Object> parameters = new LinkedHashMap<>();
    private final AvailabilityPostSearchCriteria criteria;
    private final LocalDate today;
    private final boolean useDistance;

    AvailabilityPostSearchQueryBuilder(AvailabilityPostSearchCriteria criteria, LocalDate today,
                                       boolean useDistance) {
        this.criteria = criteria;
        this.today = today;
        this.useDistance = useDistance;
        build();
    }

    Map<String, Object> parameters() {
        return parameters;
    }

    String selectSql() {
        String distance = useDistance ? DISTANCE_KM : "cast(null as double precision)";
        return "select p.id as id, " + distance + " as distance_km "
                + "from availability_post p "
                + where
                + " order by " + orderBy();
    }

    String countSql() {
        return "select count(p.id) from availability_post p " + where;
    }

    private String orderBy() {
        return switch (criteria.effectiveSort()) {
            case DISTANCE -> useDistance ? "distance_km asc nulls last, p.available_from asc" : "p.available_from asc";
            case NEWEST -> "p.created_at desc";
            case GROUP_SIZE -> "p.volunteer_count desc, p.available_from asc";
            case SOONEST -> "p.available_from asc, p.id asc";
        };
    }

    // ------------------------------------------------------------------ predicates

    private void build() {
        // Only approved, unexpired posts are ever discoverable.
        where.append("where p.status = 'APPROVED' and p.expires_at >= :today ");
        parameters.put("today", today);

        appendText();
        appendLocation();
        appendDates();
        appendWeekdays();
        appendVolunteerCount();
        appendReferenceFilters();
        appendSkills();
        appendPreferences();
        appendTimes();
        appendPostType();
    }

    private void appendText() {
        if (isBlank(criteria.textQuery())) {
            return;
        }
        String pattern = "%" + criteria.textQuery().trim().toLowerCase(Locale.ROOT) + "%";
        where.append("and (lower(coalesce(p.introduction, '')) like :textQuery ")
                .append("or lower(coalesce(p.company_name, '')) like :textQuery ")
                .append("or lower(coalesce(p.team_name, '')) like :textQuery ")
                .append("or lower(p.location_label) like :textQuery) ");
        parameters.put("textQuery", pattern);
    }

    private void appendLocation() {
        if (!useDistance) {
            return;
        }
        double lat = criteria.latitude().doubleValue();
        double lng = criteria.longitude().doubleValue();
        int searchRadius = criteria.radiusKm() == null ? 25 : criteria.radiusKm();

        // The box must contain every post that could match no matter its own travel
        // radius, so it is sized by the larger of the search radius and the maximum any
        // post is allowed to declare.
        GeoDistance.BoundingBox box = GeoDistance.boundingBox(lat, lng,
                Math.max(searchRadius, MAX_TRAVEL_RADIUS_KM));

        where.append("and p.latitude between :minLat and :maxLat ")
                .append("and p.longitude between :minLng and :maxLng ")
                .append("and ").append(DISTANCE_KM)
                .append(" <= greatest(:searchRadiusKm, p.travel_radius_km) ");
        parameters.put("minLat", box.minLatitude());
        parameters.put("maxLat", box.maxLatitude());
        parameters.put("minLng", box.minLongitude());
        parameters.put("maxLng", box.maxLongitude());
        parameters.put("centreLat", lat);
        parameters.put("centreLng", lng);
        parameters.put("searchRadiusKm", (double) searchRadius);
    }

    private void appendDates() {
        // Overlap with the searched window: the post's range must intersect it.
        if (criteria.dateFrom() != null) {
            where.append("and p.available_to >= :dateFrom ");
            parameters.put("dateFrom", criteria.dateFrom());
        }
        if (criteria.dateTo() != null) {
            where.append("and p.available_from <= :dateTo ");
            parameters.put("dateTo", criteria.dateTo());
        }
    }

    private void appendWeekdays() {
        if (isEmpty(criteria.weekdays())) {
            return;
        }
        where.append("and exists (select 1 from availability_post_weekday w "
                + "where w.availability_post_id = p.id and w.weekday in (:weekdays)) ");
        parameters.put("weekdays", criteria.weekdays());
    }

    private void appendVolunteerCount() {
        if (criteria.minVolunteers() != null) {
            where.append("and p.volunteer_count >= :minVolunteers ");
            parameters.put("minVolunteers", criteria.minVolunteers());
        }
        if (criteria.maxVolunteers() != null) {
            where.append("and p.volunteer_count <= :maxVolunteers ");
            parameters.put("maxVolunteers", criteria.maxVolunteers());
        }
    }

    private void appendReferenceFilters() {
        if (!isEmpty(criteria.activityTypeIds())) {
            where.append("and exists (select 1 from availability_post_activity_type pat "
                    + "where pat.availability_post_id = p.id and pat.activity_type_id in (:activityTypeIds)) ");
            parameters.put("activityTypeIds", criteria.activityTypeIds());
        }
        if (!isEmpty(criteria.causeTypeIds())) {
            where.append("and exists (select 1 from availability_post_cause_type pct "
                    + "where pct.availability_post_id = p.id and pct.cause_type_id in (:causeTypeIds)) ");
            parameters.put("causeTypeIds", criteria.causeTypeIds());
        }
    }

    private void appendSkills() {
        if (isEmpty(criteria.skills())) {
            return;
        }
        where.append("and exists (select 1 from availability_post_skill psk "
                + "where psk.availability_post_id = p.id and lower(psk.skill) in (:skills)) ");
        parameters.put("skills", criteria.skills().stream()
                .map(skill -> skill.toLowerCase(Locale.ROOT).trim())
                .filter(skill -> !skill.isEmpty())
                .toList());
    }

    private void appendPreferences() {
        if (criteria.budgetPreference() != null) {
            where.append("and p.budget_preference = :budgetPreference ");
            parameters.put("budgetPreference", criteria.budgetPreference().name());
        }
        if (criteria.environmentPreference() != null) {
            where.append("and p.environment_preference = :environmentPreference ");
            parameters.put("environmentPreference", criteria.environmentPreference().name());
        }
        if (criteria.physicalPreference() != null) {
            where.append("and p.physical_preference = :physicalPreference ");
            parameters.put("physicalPreference", criteria.physicalPreference().name());
        }
    }

    private void appendTimes() {
        if (criteria.earliestStartBefore() != null) {
            // "Can start by 09:00" means an unset earliest time (no preference) always
            // qualifies, and a stated one must be no later than the requested time.
            where.append("and (p.earliest_start_time is null or p.earliest_start_time <= :earliestStartBefore) ");
            parameters.put("earliestStartBefore", criteria.earliestStartBefore());
        }
        if (criteria.latestFinishAfter() != null) {
            where.append("and (p.latest_finish_time is null or p.latest_finish_time >= :latestFinishAfter) ");
            parameters.put("latestFinishAfter", criteria.latestFinishAfter());
        }
    }

    private void appendPostType() {
        if (criteria.postType() == null) {
            return;
        }
        where.append("and p.post_type = :postType ");
        parameters.put("postType", criteria.postType().name());
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private boolean isEmpty(java.util.Collection<?> values) {
        return values == null || values.isEmpty();
    }
}
