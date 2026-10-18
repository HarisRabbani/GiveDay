package com.giveday.repository;

import com.giveday.domain.SavedSearch;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface SavedSearchRepository extends JpaRepository<SavedSearch, UUID> {

    @EntityGraph(attributePaths = {"activityTypes", "causeTypes", "physicalLevel"})
    List<SavedSearch> findByUserIdOrderByCreatedAtDesc(UUID userId);

    @EntityGraph(attributePaths = {"activityTypes", "causeTypes", "physicalLevel", "user"})
    @Query("select s from SavedSearch s where s.alertsEnabled = true")
    List<SavedSearch> findAllWithAlertsEnabled();
}
