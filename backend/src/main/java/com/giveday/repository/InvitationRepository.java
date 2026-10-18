package com.giveday.repository;

import com.giveday.domain.Invitation;
import com.giveday.domain.InvitationStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface InvitationRepository extends JpaRepository<Invitation, UUID> {

    /** Loads an invitation with everything a response needs, in one query. */
    @EntityGraph(attributePaths = {"organisation", "opportunity", "slot", "availabilityPost",
            "availabilityPost.creator", "invitedBy", "recipient", "conversation", "booking"})
    @Query("select i from Invitation i where i.id = :id")
    Optional<Invitation> findDetailById(@Param("id") UUID id);

    @Query("select i from Invitation i where i.recipient.id = :userId "
            + "and (:status is null or i.status = :status) order by i.createdAt desc")
    Page<Invitation> findForRecipient(@Param("userId") UUID userId,
                                      @Param("status") InvitationStatus status,
                                      Pageable pageable);

    @Query("select i from Invitation i where i.organisation.id = :organisationId "
            + "and (:status is null or i.status = :status) order by i.createdAt desc")
    Page<Invitation> findForOrganisation(@Param("organisationId") UUID organisationId,
                                         @Param("status") InvitationStatus status,
                                         Pageable pageable);

    boolean existsByOrganisationIdAndOpportunityIdAndAvailabilityPostIdAndStatus(
            UUID organisationId, UUID opportunityId, UUID availabilityPostId, InvitationStatus status);

    List<Invitation> findByStatusAndExpiresAtBefore(InvitationStatus status, Instant cutoff);

    long countByRecipientIdAndStatus(UUID recipientId, InvitationStatus status);
}
