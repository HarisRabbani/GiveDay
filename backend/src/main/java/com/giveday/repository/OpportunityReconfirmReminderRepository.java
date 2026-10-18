package com.giveday.repository;

import com.giveday.domain.OpportunityReconfirmReminder;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface OpportunityReconfirmReminderRepository
        extends JpaRepository<OpportunityReconfirmReminder, UUID> {

    boolean existsByOpportunityIdAndReminderCycle(UUID opportunityId, String reminderCycle);
}
