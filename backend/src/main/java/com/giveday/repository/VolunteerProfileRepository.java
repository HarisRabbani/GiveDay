package com.giveday.repository;

import com.giveday.domain.VolunteerProfile;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface VolunteerProfileRepository extends JpaRepository<VolunteerProfile, UUID> {
}
