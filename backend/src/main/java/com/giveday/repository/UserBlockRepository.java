package com.giveday.repository;

import com.giveday.domain.UserBlock;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface UserBlockRepository extends JpaRepository<UserBlock, UUID> {

    Optional<UserBlock> findByBlockerIdAndBlockedId(UUID blockerId, UUID blockedId);

    List<UserBlock> findByBlockerId(UUID blockerId);

    /** True when either party has blocked the other. */
    boolean existsByBlockerIdAndBlockedId(UUID blockerId, UUID blockedId);
}
