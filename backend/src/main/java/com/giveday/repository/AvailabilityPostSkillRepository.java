package com.giveday.repository;

import com.giveday.domain.AvailabilityPostSkill;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface AvailabilityPostSkillRepository extends JpaRepository<AvailabilityPostSkill, UUID> {

    List<AvailabilityPostSkill> findByAvailabilityPostId(UUID availabilityPostId);

    List<AvailabilityPostSkill> findByAvailabilityPostIdIn(Collection<UUID> availabilityPostIds);

    void deleteByAvailabilityPostId(UUID availabilityPostId);
}
