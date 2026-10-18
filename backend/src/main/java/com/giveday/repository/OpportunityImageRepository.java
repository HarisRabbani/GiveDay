package com.giveday.repository;

import com.giveday.domain.OpportunityImage;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface OpportunityImageRepository extends JpaRepository<OpportunityImage, UUID> {

    List<OpportunityImage> findByOpportunityIdOrderBySortOrderAsc(UUID opportunityId);

    List<OpportunityImage> findByOpportunityIdIn(Collection<UUID> opportunityIds);

    long countByOpportunityId(UUID opportunityId);

    Optional<OpportunityImage> findByOpportunityIdAndMediaId(UUID opportunityId, UUID mediaId);

    /**
     * Organisations that own an opportunity this media is attached to. Used to decide
     * whether a caller may preview media that is not yet approved.
     */
    @Query("select i.opportunity.organisation.id from OpportunityImage i where i.media.id = :mediaId")
    List<UUID> findOwningOrganisationIds(@Param("mediaId") UUID mediaId);

    /** The image a card should show: the primary one, else the lowest sort order. */
    @Query("select i from OpportunityImage i where i.opportunity.id in :opportunityIds "
            + "order by i.primaryImage desc, i.sortOrder asc")
    List<OpportunityImage> findCardImages(@Param("opportunityIds") Collection<UUID> opportunityIds);
}
