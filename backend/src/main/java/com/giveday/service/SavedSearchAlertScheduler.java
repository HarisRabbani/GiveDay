package com.giveday.service;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.Opportunity;
import com.giveday.domain.SavedSearch;
import com.giveday.domain.SavedSearchMatch;
import com.giveday.dto.OpportunityCardResponse;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.notification.NotificationType;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.SavedSearchMatchRepository;
import com.giveday.repository.SavedSearchRepository;
import com.giveday.search.OpportunitySearchService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Tells people when something new matches a search they saved.
 *
 * <p>The {@code saved_search_match} table records every pairing already notified, and its
 * unique constraint on (saved search, opportunity) is what actually guarantees a user is
 * never told about the same opportunity twice for the same search. One notification is
 * raised per saved search per run, summarising the new matches, rather than one per
 * opportunity — a search matching twenty new listings should not produce twenty alerts.
 */
@Component
public class SavedSearchAlertScheduler {

    private static final Logger log = LoggerFactory.getLogger(SavedSearchAlertScheduler.class);

    private final SavedSearchRepository savedSearchRepository;
    private final SavedSearchMatchRepository matchRepository;
    private final OpportunityRepository opportunityRepository;
    private final SavedSearchService savedSearchService;
    private final OpportunitySearchService searchService;
    private final NotificationDispatcher notifications;
    private final GiveDayProperties properties;
    private final Clock clock;

    public SavedSearchAlertScheduler(SavedSearchRepository savedSearchRepository,
                                     SavedSearchMatchRepository matchRepository,
                                     OpportunityRepository opportunityRepository,
                                     SavedSearchService savedSearchService,
                                     OpportunitySearchService searchService,
                                     NotificationDispatcher notifications,
                                     GiveDayProperties properties,
                                     Clock clock) {
        this.savedSearchRepository = savedSearchRepository;
        this.matchRepository = matchRepository;
        this.opportunityRepository = opportunityRepository;
        this.savedSearchService = savedSearchService;
        this.searchService = searchService;
        this.notifications = notifications;
        this.properties = properties;
        this.clock = clock;
    }

    @Scheduled(cron = "${giveday.saved-search.alert-cron}")
    public void run() {
        List<SavedSearch> searches = savedSearchRepository.findAllWithAlertsEnabled();
        if (searches.isEmpty()) {
            return;
        }
        int alerted = 0;
        for (SavedSearch search : searches) {
            try {
                if (processOne(search.getId())) {
                    alerted++;
                }
            } catch (RuntimeException e) {
                // One broken saved search must not stop the rest of the run.
                log.warn("Saved search alert failed for {}: {}", search.getId(), e.getMessage());
            }
        }
        log.info("Saved search alerts: {} of {} searches had new matches", alerted, searches.size());
    }

    /**
     * @return true when this saved search produced an alert.
     */
    @Transactional
    public boolean processOne(UUID savedSearchId) {
        SavedSearch search = savedSearchRepository.findById(savedSearchId).orElse(null);
        if (search == null || !search.isAlertsEnabled()) {
            return false;
        }

        int limit = properties.savedSearch().maxOpportunitiesPerAlert();
        List<OpportunityCardResponse> results = searchService
                .search(savedSearchService.toCriteria(search), 0, Math.max(limit * 2, limit))
                .results()
                .items();
        if (results.isEmpty()) {
            return false;
        }

        Set<UUID> alreadyNotified = new HashSet<>(
                matchRepository.findNotifiedOpportunityIds(savedSearchId));

        List<OpportunityCardResponse> fresh = new ArrayList<>();
        for (OpportunityCardResponse card : results) {
            if (fresh.size() >= limit) {
                break;
            }
            if (alreadyNotified.contains(card.id())) {
                continue;
            }
            fresh.add(card);
        }
        if (fresh.isEmpty()) {
            return false;
        }

        for (OpportunityCardResponse card : fresh) {
            Opportunity opportunity = opportunityRepository.getReferenceById(card.id());
            SavedSearchMatch match = new SavedSearchMatch();
            match.setSavedSearch(search);
            match.setOpportunity(opportunity);
            match.setNotifiedAt(Instant.now(clock));
            matchRepository.save(match);
        }

        notifications.dispatch(new NotificationDispatcher.Request(
                search.getUser().getId(),
                NotificationType.SAVED_SEARCH_MATCH,
                fresh.size() == 1
                        ? "A new opportunity matches \"" + search.getName() + "\""
                        : fresh.size() + " new opportunities match \"" + search.getName() + "\"",
                summarise(fresh),
                "/my/saved-searches",
                "SAVED_SEARCH",
                search.getId()));

        search.setLastNotifiedAt(Instant.now(clock));
        return true;
    }

    private String summarise(List<OpportunityCardResponse> matches) {
        StringBuilder summary = new StringBuilder();
        for (int i = 0; i < Math.min(3, matches.size()); i++) {
            if (i > 0) {
                summary.append("; ");
            }
            summary.append(matches.get(i).title());
        }
        if (matches.size() > 3) {
            summary.append(" and ").append(matches.size() - 3).append(" more");
        }
        return summary.toString();
    }
}
