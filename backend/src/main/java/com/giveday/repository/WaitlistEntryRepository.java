package com.giveday.repository;

import com.giveday.domain.WaitlistEntry;
import com.giveday.domain.WaitlistStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WaitlistEntryRepository extends JpaRepository<WaitlistEntry, UUID> {

    Optional<WaitlistEntry> findBySlotIdAndUserId(UUID slotId, UUID userId);

    List<WaitlistEntry> findBySlotIdOrderByCreatedAtAsc(UUID slotId);

    List<WaitlistEntry> findBySlotIdAndStatusOrderByCreatedAtAsc(UUID slotId, WaitlistStatus status);

    List<WaitlistEntry> findByUserId(UUID userId);

    /** Offers that have gone unanswered past the cut-off, oldest first. */
    List<WaitlistEntry> findByStatusAndInvitedAtBefore(WaitlistStatus status, java.time.Instant cutoff);
}
