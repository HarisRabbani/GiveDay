package com.giveday.repository;

import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.SlotStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface OpportunitySlotRepository extends JpaRepository<OpportunitySlot, UUID> {

    /**
     * Loads a slot with a pessimistic write lock.
     *
     * <p>This is the lock that makes booking acceptance safe: it is taken before accepted
     * capacity is recomputed, so two concurrent acceptances serialise and the second sees
     * the first's committed total instead of a stale one.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from OpportunitySlot s where s.id = :id")
    Optional<OpportunitySlot> findByIdForUpdate(@Param("id") UUID id);

    List<OpportunitySlot> findByOpportunityIdOrderBySlotDateAscStartTimeAsc(UUID opportunityId);

    long countByOpportunityId(UUID opportunityId);

    @Query("""
            select s from OpportunitySlot s
            where s.opportunity.id = :opportunityId
              and (cast(:from as LocalDate) is null or s.slotDate >= :from)
              and (cast(:to as LocalDate) is null or s.slotDate <= :to)
            order by s.slotDate asc, s.startTime asc
            """)
    List<OpportunitySlot> findByOpportunityInRange(@Param("opportunityId") UUID opportunityId,
                                                   @Param("from") LocalDate from,
                                                   @Param("to") LocalDate to);

    boolean existsByOpportunityIdAndSlotDateAndStartTimeAndEndTime(UUID opportunityId, LocalDate slotDate,
                                                                   LocalTime startTime, LocalTime endTime);

    long countByOpportunityIdAndStatusAndSlotDateGreaterThanEqual(UUID opportunityId, SlotStatus status,
                                                                  LocalDate from);

    /**
     * Capacity already consumed on each of the given slots.
     *
     * <p>Only ACCEPTED bookings consume capacity — a REQUESTED booking does not — which is
     * what lets an organisation hold several requests against the same slot and choose.
     */
    @Query("""
            select b.slot.id, coalesce(sum(b.partySize), 0)
            from Booking b
            where b.slot.id in :slotIds
              and b.status = com.giveday.domain.BookingStatus.ACCEPTED
            group by b.slot.id
            """)
    List<Object[]> findBookedCapacityBySlotIds(@Param("slotIds") Collection<UUID> slotIds);

    @Query("""
            select coalesce(sum(b.partySize), 0)
            from Booking b
            where b.slot.id = :slotId
              and b.status = com.giveday.domain.BookingStatus.ACCEPTED
            """)
    int findBookedCapacity(@Param("slotId") UUID slotId);

    /** Open, future slots for an opportunity, soonest first. */
    @Query("""
            select s from OpportunitySlot s
            where s.opportunity.id = :opportunityId
              and s.status = com.giveday.domain.SlotStatus.OPEN
              and s.slotDate >= :from
            order by s.slotDate asc, s.startTime asc
            """)
    List<OpportunitySlot> findUpcomingOpen(@Param("opportunityId") UUID opportunityId,
                                           @Param("from") LocalDate from);
}
