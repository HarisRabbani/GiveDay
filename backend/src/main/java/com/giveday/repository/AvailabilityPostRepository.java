package com.giveday.repository;

import com.giveday.domain.AvailabilityPost;
import com.giveday.domain.AvailabilityPostStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AvailabilityPostRepository extends JpaRepository<AvailabilityPost, UUID> {

    @EntityGraph(attributePaths = {"creator", "activityTypes", "causeTypes", "weekdays"})
    @Query("select p from AvailabilityPost p where p.id = :id")
    Optional<AvailabilityPost> findDetailById(@Param("id") UUID id);

    @EntityGraph(attributePaths = {"creator", "activityTypes", "causeTypes", "weekdays"})
    @Query("select p from AvailabilityPost p where p.id in :ids")
    List<AvailabilityPost> findDetailByIds(@Param("ids") Collection<UUID> ids);

    @EntityGraph(attributePaths = {"creator", "activityTypes", "causeTypes", "weekdays"})
    Page<AvailabilityPost> findByCreatorIdOrderByCreatedAtDesc(UUID creatorId, Pageable pageable);

    Page<AvailabilityPost> findByStatus(AvailabilityPostStatus status, Pageable pageable);

    long countByStatus(AvailabilityPostStatus status);

    /** Approved posts that have passed their expiry date, for the scheduled sweep. */
    List<AvailabilityPost> findByStatusAndExpiresAtBefore(AvailabilityPostStatus status, LocalDate date);
}
