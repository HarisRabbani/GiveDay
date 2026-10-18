package com.giveday.service;

import com.giveday.domain.ActivityType;
import com.giveday.domain.CauseType;
import com.giveday.domain.SavedSearch;
import com.giveday.dto.SavedSearchRequest;
import com.giveday.dto.SavedSearchResponse;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.SavedSearchRepository;
import com.giveday.search.OpportunitySearchCriteria;
import com.giveday.search.OpportunitySearchService;
import com.giveday.dto.OpportunitySearchResponse;
import com.giveday.support.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Saved searches: the structured filter values a volunteer wants to be alerted about.
 *
 * <p>Persists the same shape {@link OpportunitySearchCriteria} understands, so the alert
 * scheduler and the "run" endpoint replay a saved search through the real search engine
 * rather than a second, parallel implementation.
 */
@Service
public class SavedSearchService {

    private final SavedSearchRepository savedSearchRepository;
    private final ReferenceDataService referenceData;
    private final AppUserRepository userRepository;
    private final OpportunitySearchService searchService;

    public SavedSearchService(SavedSearchRepository savedSearchRepository,
                              ReferenceDataService referenceData,
                              AppUserRepository userRepository,
                              OpportunitySearchService searchService) {
        this.savedSearchRepository = savedSearchRepository;
        this.referenceData = referenceData;
        this.userRepository = userRepository;
        this.searchService = searchService;
    }

    @Transactional
    public SavedSearchResponse create(UUID userId, SavedSearchRequest request) {
        SavedSearch search = new SavedSearch();
        search.setUser(userRepository.getReferenceById(userId));
        applyRequest(search, request);
        savedSearchRepository.save(search);
        return toResponse(search);
    }

    @Transactional
    public SavedSearchResponse update(UUID userId, UUID id, SavedSearchRequest request) {
        SavedSearch search = requireOwned(userId, id);
        applyRequest(search, request);
        return toResponse(search);
    }

    @Transactional
    public void delete(UUID userId, UUID id) {
        savedSearchRepository.delete(requireOwned(userId, id));
    }

    @Transactional(readOnly = true)
    public SavedSearchResponse get(UUID userId, UUID id) {
        return toResponse(requireOwned(userId, id));
    }

    @Transactional(readOnly = true)
    public List<SavedSearchResponse> list(UUID userId) {
        return savedSearchRepository.findByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public OpportunitySearchResponse run(UUID userId, UUID id, int page, int pageSize) {
        SavedSearch search = requireOwned(userId, id);
        return searchService.search(toCriteria(search), page, pageSize);
    }

    // ------------------------------------------------------------------ internals

    private SavedSearch requireOwned(UUID userId, UUID id) {
        SavedSearch search = savedSearchRepository.findById(id)
                .orElseThrow(() -> ApiException.notFound("Saved search"));
        if (!search.getUser().getId().equals(userId)) {
            throw ApiException.forbidden("This is not your saved search");
        }
        return search;
    }

    private void applyRequest(SavedSearch search, SavedSearchRequest request) {
        search.setName(request.name().trim());
        search.setTextQuery(blankToNull(request.textQuery()));
        search.setLocationLabel(blankToNull(request.locationLabel()));
        search.setLatitude(request.latitude());
        search.setLongitude(request.longitude());
        search.setRadiusKm(request.radiusKm());
        search.setDateFrom(request.dateFrom());
        search.setDateTo(request.dateTo());
        search.setTimeOfDay(request.timeOfDay());
        search.setGroupSize(request.groupSize());
        search.setCostFilter(request.costFilter());
        search.setEnvironment(request.environment());
        search.setPhysicalLevel(request.physicalLevelCode() == null ? null
                : referenceData.resolvePhysicalLevel(request.physicalLevelCode()));
        search.setCorporateFriendly(request.corporateFriendly());
        search.setWheelchairAccessible(request.wheelchairAccessible());
        search.setDbsRequired(request.dbsRequired());
        search.setRemoteOnly(request.remoteOnly());
        search.setMinDurationMinutes(request.minDurationMinutes());
        search.setMaxDurationMinutes(request.maxDurationMinutes());
        search.setAlertsEnabled(request.alertsEnabled());

        search.getActivityTypes().clear();
        if (request.activityTypeIds() != null && !request.activityTypeIds().isEmpty()) {
            search.getActivityTypes().addAll(referenceData.resolveActivityTypes(request.activityTypeIds()));
        }
        search.getCauseTypes().clear();
        if (request.causeTypeIds() != null && !request.causeTypeIds().isEmpty()) {
            search.getCauseTypes().addAll(referenceData.resolveCauseTypes(request.causeTypeIds()));
        }
    }

    /**
     * Converts the stored filter values into the criteria the real search engine consumes.
     * Public so the saved-search alert scheduler can replay the same search.
     */
    public OpportunitySearchCriteria toCriteria(SavedSearch search) {
        Boolean remote = Boolean.TRUE.equals(search.getRemoteOnly()) ? Boolean.TRUE : null;
        return new OpportunitySearchCriteria(
                search.getTextQuery(),
                search.getLocationLabel(),
                search.getLatitude(),
                search.getLongitude(),
                search.getRadiusKm(),
                null,
                remote,
                search.getDateFrom(),
                search.getDateTo(),
                search.getTimeOfDay() == null ? null : Set.of(search.getTimeOfDay()),
                search.getMinDurationMinutes(),
                search.getMaxDurationMinutes(),
                search.getGroupSize(),
                toIds(search.getActivityTypes(), ActivityType::getId),
                toIds(search.getCauseTypes(), CauseType::getId),
                search.getCostFilter() == null ? null : Set.of(search.getCostFilter()),
                search.getEnvironment() == null ? null : Set.of(search.getEnvironment()),
                search.getPhysicalLevel() == null ? null : Set.of(search.getPhysicalLevel().getCode()),
                null,
                search.getCorporateFriendly(),
                search.getWheelchairAccessible(),
                search.getDbsRequired(),
                null,
                null,
                null,
                null,
                null,
                null,
                OpportunitySearchCriteria.SortOrder.SOONEST);
    }

    private <T> Set<UUID> toIds(Set<T> entities, Function<T, UUID> idExtractor) {
        return entities == null || entities.isEmpty() ? null
                : entities.stream().map(idExtractor).collect(Collectors.toCollection(LinkedHashSet::new));
    }

    private SavedSearchResponse toResponse(SavedSearch search) {
        return new SavedSearchResponse(
                search.getId(),
                search.getName(),
                search.getTextQuery(),
                search.getLocationLabel(),
                search.getLatitude(),
                search.getLongitude(),
                search.getRadiusKm(),
                search.getDateFrom(),
                search.getDateTo(),
                search.getTimeOfDay(),
                search.getGroupSize(),
                search.getCostFilter(),
                search.getEnvironment(),
                search.getPhysicalLevel() == null ? null : ReferenceDataService.toDto(search.getPhysicalLevel()),
                search.getCorporateFriendly(),
                search.getWheelchairAccessible(),
                search.getDbsRequired(),
                search.getRemoteOnly(),
                search.getMinDurationMinutes(),
                search.getMaxDurationMinutes(),
                search.getActivityTypes().stream().map(ReferenceDataService::toDto).toList(),
                search.getCauseTypes().stream().map(ReferenceDataService::toDto).toList(),
                search.isAlertsEnabled(),
                search.getLastNotifiedAt(),
                search.getCreatedAt(),
                search.getUpdatedAt());
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
