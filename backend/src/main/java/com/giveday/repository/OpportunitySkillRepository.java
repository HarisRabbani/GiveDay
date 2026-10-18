package com.giveday.repository;

import com.giveday.domain.OpportunitySkill;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface OpportunitySkillRepository extends JpaRepository<OpportunitySkill, UUID> {

    List<OpportunitySkill> findByOpportunityId(UUID opportunityId);

    List<OpportunitySkill> findByOpportunityIdIn(Collection<UUID> opportunityIds);

    void deleteByOpportunityId(UUID opportunityId);
}
