package com.giveday.repository;

import com.giveday.domain.FavouriteOpportunity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface FavouriteOpportunityRepository extends JpaRepository<FavouriteOpportunity, UUID> {

    Optional<FavouriteOpportunity> findByUserIdAndOpportunityId(UUID userId, UUID opportunityId);

    boolean existsByUserIdAndOpportunityId(UUID userId, UUID opportunityId);

    Page<FavouriteOpportunity> findByUserIdOrderByCreatedAtDesc(UUID userId, Pageable pageable);

    /** Which of the given opportunities this user has favourited, for search result cards. */
    @Query("select f.opportunity.id from FavouriteOpportunity f "
            + "where f.user.id = :userId and f.opportunity.id in :opportunityIds")
    List<UUID> findFavouritedIds(@Param("userId") UUID userId,
                                 @Param("opportunityIds") Collection<UUID> opportunityIds);
}
