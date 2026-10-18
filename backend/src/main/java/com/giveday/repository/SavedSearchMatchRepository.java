package com.giveday.repository;

import com.giveday.domain.SavedSearchMatch;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface SavedSearchMatchRepository extends JpaRepository<SavedSearchMatch, UUID> {

    /**
     * Opportunity ids already notified for this saved search. The unique constraint on
     * (saved_search_id, opportunity_id) is what guarantees a user is never told about the
     * same opportunity twice for the same search.
     */
    @Query("select m.opportunity.id from SavedSearchMatch m where m.savedSearch.id = :savedSearchId")
    List<UUID> findNotifiedOpportunityIds(@Param("savedSearchId") UUID savedSearchId);

    boolean existsBySavedSearchIdAndOpportunityId(UUID savedSearchId, UUID opportunityId);
}
