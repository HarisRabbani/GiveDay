package com.giveday.repository;

import com.giveday.domain.AppSeedRun;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface AppSeedRunRepository extends JpaRepository<AppSeedRun, UUID> {

    Optional<AppSeedRun> findBySeedId(String seedId);

    boolean existsBySeedId(String seedId);
}
