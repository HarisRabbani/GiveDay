package com.giveday.repository;

import com.giveday.domain.Booking;
import com.giveday.domain.BookingStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BookingRepository extends JpaRepository<Booking, UUID> {

    Optional<Booking> findByReference(String reference);

    boolean existsByReference(String reference);

    boolean existsBySlotIdAndOrganiserIdAndStatusIn(UUID slotId, UUID organiserId,
                                                    Collection<BookingStatus> statuses);

    /**
     * Capacity already consumed on a slot. Only ACCEPTED bookings count, which is what
     * lets an organisation hold several competing requests against the same slot.
     */
    @Query("select coalesce(sum(b.partySize), 0) from Booking b "
            + "where b.slot.id = :slotId and b.status = com.giveday.domain.BookingStatus.ACCEPTED")
    int sumAcceptedPartySize(@Param("slotId") UUID slotId);

    @Query("select b from Booking b where b.organiser.id = :userId "
            + "and (:status is null or b.status = :status) "
            + "order by b.slot.slotDate desc, b.slot.startTime desc")
    Page<Booking> findForOrganiser(@Param("userId") UUID userId,
                                   @Param("status") BookingStatus status,
                                   Pageable pageable);

    @Query("select b from Booking b where b.organiser.id = :userId "
            + "and b.status in :statuses and b.slot.slotDate >= :from "
            + "order by b.slot.slotDate asc, b.slot.startTime asc")
    Page<Booking> findUpcomingForOrganiser(@Param("userId") UUID userId,
                                           @Param("statuses") Collection<BookingStatus> statuses,
                                           @Param("from") LocalDate from,
                                           Pageable pageable);

    @Query("select b from Booking b where b.organiser.id = :userId "
            + "and b.status = com.giveday.domain.BookingStatus.COMPLETED "
            + "order by b.slot.slotDate desc")
    Page<Booking> findCompletedForOrganiser(@Param("userId") UUID userId, Pageable pageable);

    /**
     * An organisation's bookings, narrowed however the coordinator needs.
     *
     * <p>The UUID filters are cast explicitly: PostgreSQL cannot infer the type of a bare
     * null bind parameter, and an uncast one makes the whole query fail with "could not
     * determine data type of parameter" the moment the filter is left out.
     */
    @Query("select b from Booking b where b.opportunity.organisation.id = :organisationId "
            + "and (:status is null or b.status = :status) "
            + "and (:from is null or b.slot.slotDate >= :from) "
            + "and (:to is null or b.slot.slotDate <= :to) "
            + "and (cast(:opportunityId as java.util.UUID) is null or b.opportunity.id = :opportunityId) "
            + "and (cast(:slotId as java.util.UUID) is null or b.slot.id = :slotId) "
            + "order by b.slot.slotDate asc, b.slot.startTime asc")
    Page<Booking> findForOrganisation(@Param("organisationId") UUID organisationId,
                                      @Param("status") BookingStatus status,
                                      @Param("from") LocalDate from,
                                      @Param("to") LocalDate to,
                                      @Param("opportunityId") UUID opportunityId,
                                      @Param("slotId") UUID slotId,
                                      Pageable pageable);

    @Query("select b from Booking b where b.opportunity.organisation.id = :organisationId "
            + "and b.status = com.giveday.domain.BookingStatus.ACCEPTED and b.slot.slotDate >= :from "
            + "order by b.slot.slotDate asc, b.slot.startTime asc")
    Page<Booking> findUpcomingTeams(@Param("organisationId") UUID organisationId,
                                    @Param("from") LocalDate from,
                                    Pageable pageable);

    List<Booking> findBySlotIdAndStatus(UUID slotId, BookingStatus status);

    long countByStatus(BookingStatus status);

    long countByOrganiserId(UUID organiserId);

    @Query("select count(b) from Booking b "
            + "where b.status = com.giveday.domain.BookingStatus.ACCEPTED and b.slot.slotDate >= :from")
    long countUpcomingAccepted(@Param("from") LocalDate from);

    long countByRequestedAtBetween(java.time.Instant from, java.time.Instant to);

    /** Accepted bookings whose slot falls on a given date, used by the reminder job. */
    @Query("select b from Booking b "
            + "where b.status = com.giveday.domain.BookingStatus.ACCEPTED and b.slot.slotDate = :date")
    List<Booking> findAcceptedOnDate(@Param("date") LocalDate date);

    /** Completed bookings this user has not yet written a public review for. */
    @Query("select b from Booking b where b.organiser.id = :userId "
            + "and b.status = com.giveday.domain.BookingStatus.COMPLETED "
            + "and not exists (select 1 from Review r where r.booking = b "
            + "and r.direction = com.giveday.domain.ReviewDirection.VOLUNTEER_TO_ORGANISATION) "
            + "order by b.slot.slotDate desc")
    List<Booking> findAwaitingVolunteerReview(@Param("userId") UUID userId);
}
