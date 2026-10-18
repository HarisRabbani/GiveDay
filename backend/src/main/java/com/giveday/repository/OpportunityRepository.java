package com.giveday.repository;

import com.giveday.domain.ModerationStatus;
import com.giveday.domain.Opportunity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface OpportunityRepository extends JpaRepository<Opportunity, UUID> {

    /**
     * Loads an opportunity with everything the detail page needs in one query, so
     * rendering it does not trigger a lazy load per association.
     */
    @EntityGraph(attributePaths = {"organisation", "activityTypes", "causeTypes", "physicalLevel"})
    @Query("select o from Opportunity o where o.id = :id")
    Optional<Opportunity> findDetailById(@Param("id") UUID id);

    @EntityGraph(attributePaths = {"organisation", "activityTypes", "causeTypes", "physicalLevel"})
    @Query("select o from Opportunity o where o.id in :ids")
    List<Opportunity> findDetailByIds(@Param("ids") Collection<UUID> ids);

    Page<Opportunity> findByOrganisationId(UUID organisationId, Pageable pageable);

    Page<Opportunity> findByOrganisationIdAndModerationStatus(UUID organisationId,
                                                              ModerationStatus moderationStatus,
                                                              Pageable pageable);

    long countByOrganisationIdAndModerationStatus(UUID organisationId, ModerationStatus moderationStatus);

    long countByModerationStatus(ModerationStatus moderationStatus);

    long countByCreatedById(UUID userId);

    List<Opportunity> findByOrganisationIdAndModerationStatus(UUID organisationId,
                                                              ModerationStatus moderationStatus);

    @EntityGraph(attributePaths = {"organisation", "activityTypes", "causeTypes"})
    @Query("""
            select o from Opportunity o
            where o.moderationStatus = :status
              and (cast(:q as String) is null
                   or lower(o.title) like lower(concat('%', cast(:q as String), '%'))
                   or lower(o.organisation.name) like lower(concat('%', cast(:q as String), '%')))
            """)
    Page<Opportunity> searchByStatus(@Param("status") ModerationStatus status,
                                     @Param("q") String q,
                                     Pageable pageable);

    @EntityGraph(attributePaths = {"organisation", "activityTypes", "causeTypes"})
    @Query("""
            select o from Opportunity o
            where (cast(:q as String) is null
                   or lower(o.title) like lower(concat('%', cast(:q as String), '%'))
                   or lower(o.organisation.name) like lower(concat('%', cast(:q as String), '%')))
            """)
    Page<Opportunity> searchAll(@Param("q") String q, Pageable pageable);

    /**
     * Approved opportunities whose availability was last confirmed before the cut-off.
     * Drives both the freshness reminder and the transition to NEEDS_RECONFIRMATION.
     */
    @Query("""
            select o from Opportunity o
            where o.moderationStatus = com.giveday.domain.ModerationStatus.APPROVED
              and coalesce(o.lastAvailabilityConfirmedAt, o.publishedAt, o.createdAt) < :cutoff
            """)
    List<Opportunity> findApprovedConfirmedBefore(@Param("cutoff") Instant cutoff);

    /**
     * Approved opportunities that have become stale enough to need a reminder but are not
     * yet past the hard staleness threshold.
     */
    @Query("""
            select o from Opportunity o
            where o.moderationStatus = com.giveday.domain.ModerationStatus.APPROVED
              and coalesce(o.lastAvailabilityConfirmedAt, o.publishedAt, o.createdAt) < :remindCutoff
              and coalesce(o.lastAvailabilityConfirmedAt, o.publishedAt, o.createdAt) >= :staleCutoff
            """)
    List<Opportunity> findApprovedNeedingReminder(@Param("remindCutoff") Instant remindCutoff,
                                                  @Param("staleCutoff") Instant staleCutoff);

    /** Used when an organisation is suspended or restored. */
    List<Opportunity> findByOrganisationIdAndModerationStatusIn(UUID organisationId,
                                                                Collection<ModerationStatus> statuses);
}
