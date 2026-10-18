package com.giveday.repository;

import com.giveday.domain.ModerationAction;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.UUID;

public interface ModerationActionRepository extends JpaRepository<ModerationAction, UUID> {

    @Query("select a from ModerationAction a where "
            + "(:entityType is null or a.entityType = :entityType) "
            + "and (:entityId is null or a.entityId = :entityId) "
            + "and (:adminUserId is null or a.admin.id = :adminUserId) "
            + "order by a.createdAt desc")
    Page<ModerationAction> search(@Param("entityType") String entityType,
                                  @Param("entityId") UUID entityId,
                                  @Param("adminUserId") UUID adminUserId,
                                  Pageable pageable);
}
