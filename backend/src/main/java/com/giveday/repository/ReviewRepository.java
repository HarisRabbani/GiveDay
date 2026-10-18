package com.giveday.repository;

import com.giveday.domain.Review;
import com.giveday.domain.ReviewDirection;
import com.giveday.domain.ReviewStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface ReviewRepository extends JpaRepository<Review, UUID> {

    boolean existsByBookingIdAndDirection(UUID bookingId, ReviewDirection direction);

    Page<Review> findByOrganisationIdAndDirectionAndStatus(UUID organisationId, ReviewDirection direction,
                                                           ReviewStatus status, Pageable pageable);

    Page<Review> findByOpportunityIdAndDirectionAndStatus(UUID opportunityId, ReviewDirection direction,
                                                           ReviewStatus status, Pageable pageable);

    Page<Review> findBySubjectIdAndDirectionAndStatus(UUID subjectId, ReviewDirection direction,
                                                      ReviewStatus status, Pageable pageable);

    Page<Review> findByAuthorIdOrderByCreatedAtDesc(UUID authorId, Pageable pageable);

    Page<Review> findByStatus(ReviewStatus status, Pageable pageable);

    long countByStatus(ReviewStatus status);

    /**
     * The admin review queue: optionally filtered by status, and optionally restricted to
     * reviews that have at least one content report against them.
     */
    @Query("""
            select r from Review r
            where (:status is null or r.status = :status)
              and (:reportedOnly = false or exists (
                    select 1 from ContentReport cr
                    where cr.entityType = com.giveday.domain.ReportEntityType.REVIEW
                      and cr.entityId = r.id))
            order by r.createdAt desc
            """)
    Page<Review> searchForAdmin(@Param("status") ReviewStatus status,
                                @Param("reportedOnly") boolean reportedOnly,
                                Pageable pageable);

    /** Average and count of the public reviews that count towards a rating. */
    @Query("select coalesce(avg(r.overallRating), 0), count(r) from Review r "
            + "where r.organisation.id = :organisationId "
            + "and r.direction = com.giveday.domain.ReviewDirection.VOLUNTEER_TO_ORGANISATION "
            + "and r.status = com.giveday.domain.ReviewStatus.PUBLISHED and r.overallRating is not null")
    List<Object[]> organisationRating(@Param("organisationId") UUID organisationId);

    @Query("select coalesce(avg(r.overallRating), 0), count(r) from Review r "
            + "where r.opportunity.id = :opportunityId "
            + "and r.direction = com.giveday.domain.ReviewDirection.VOLUNTEER_TO_ORGANISATION "
            + "and r.status = com.giveday.domain.ReviewStatus.PUBLISHED and r.overallRating is not null")
    List<Object[]> opportunityRating(@Param("opportunityId") UUID opportunityId);

    /** Rating distribution (1..5 with counts) for the review breakdown panel. */
    @Query("select r.overallRating, count(r) from Review r "
            + "where r.organisation.id = :organisationId "
            + "and r.direction = com.giveday.domain.ReviewDirection.VOLUNTEER_TO_ORGANISATION "
            + "and r.status = com.giveday.domain.ReviewStatus.PUBLISHED and r.overallRating is not null "
            + "group by r.overallRating")
    List<Object[]> organisationRatingBreakdown(@Param("organisationId") UUID organisationId);

    /** Same breakdown, scoped to a single opportunity rather than the whole organisation. */
    @Query("select r.overallRating, count(r) from Review r "
            + "where r.opportunity.id = :opportunityId "
            + "and r.direction = com.giveday.domain.ReviewDirection.VOLUNTEER_TO_ORGANISATION "
            + "and r.status = com.giveday.domain.ReviewStatus.PUBLISHED and r.overallRating is not null "
            + "group by r.overallRating")
    List<Object[]> opportunityRatingBreakdown(@Param("opportunityId") UUID opportunityId);
}
