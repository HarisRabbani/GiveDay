package com.giveday.repository;

import com.giveday.domain.MediaAsset;
import com.giveday.domain.MediaModerationStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface MediaAssetRepository extends JpaRepository<MediaAsset, UUID> {

    @EntityGraph(attributePaths = "uploadedBy")
    Page<MediaAsset> findByModerationStatus(MediaModerationStatus moderationStatus, Pageable pageable);

    long countByModerationStatus(MediaModerationStatus moderationStatus);
}
