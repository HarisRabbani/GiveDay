package com.giveday.repository;

import com.giveday.domain.ContentReport;
import com.giveday.domain.ReportEntityType;
import com.giveday.domain.ReportStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface ContentReportRepository extends JpaRepository<ContentReport, UUID> {

    Page<ContentReport> findByStatusOrderByCreatedAtDesc(ReportStatus status, Pageable pageable);

    Page<ContentReport> findByStatusInOrderByCreatedAtDesc(Collection<ReportStatus> statuses,
                                                            Pageable pageable);

    Page<ContentReport> findByReporterIdOrderByCreatedAtDesc(UUID reporterId, Pageable pageable);

    boolean existsByReporterIdAndEntityTypeAndEntityIdAndStatus(UUID reporterId,
                                                                ReportEntityType entityType,
                                                                UUID entityId, ReportStatus status);

    List<ContentReport> findByEntityTypeAndEntityId(ReportEntityType entityType, UUID entityId);

    long countByStatus(ReportStatus status);

    long countByStatusIn(Collection<ReportStatus> statuses);

    long countByReporterId(UUID reporterId);

    boolean existsByEntityTypeAndEntityId(ReportEntityType entityType, UUID entityId);
}
