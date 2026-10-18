package com.giveday.service;

import com.giveday.domain.ActivityType;
import com.giveday.domain.CauseType;
import com.giveday.domain.PhysicalLevel;
import com.giveday.domain.ReportReason;
import com.giveday.dto.ActivityTypeDto;
import com.giveday.dto.CauseTypeDto;
import com.giveday.dto.PhysicalLevelDto;
import com.giveday.dto.ReferenceDataResponse;
import com.giveday.dto.ReportReasonDto;
import com.giveday.repository.ActivityTypeRepository;
import com.giveday.repository.CauseTypeRepository;
import com.giveday.repository.PhysicalLevelRepository;
import com.giveday.repository.ReportReasonRepository;
import com.giveday.support.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Reads the database-driven reference values: activity types, causes, physical levels and
 * report reasons.
 *
 * <p>These rows are inserted by Flyway and never change at runtime, so the lists are
 * cached in memory after the first read. Lookups used when saving an opportunity resolve
 * ids through the repository so that an unknown id is rejected rather than silently
 * ignored.
 */
@Service
public class ReferenceDataService {

    private final ActivityTypeRepository activityTypeRepository;
    private final CauseTypeRepository causeTypeRepository;
    private final PhysicalLevelRepository physicalLevelRepository;
    private final ReportReasonRepository reportReasonRepository;

    private volatile ReferenceDataResponse cached;

    public ReferenceDataService(ActivityTypeRepository activityTypeRepository,
                                CauseTypeRepository causeTypeRepository,
                                PhysicalLevelRepository physicalLevelRepository,
                                ReportReasonRepository reportReasonRepository) {
        this.activityTypeRepository = activityTypeRepository;
        this.causeTypeRepository = causeTypeRepository;
        this.physicalLevelRepository = physicalLevelRepository;
        this.reportReasonRepository = reportReasonRepository;
    }

    @Transactional(readOnly = true)
    public ReferenceDataResponse all() {
        ReferenceDataResponse snapshot = cached;
        if (snapshot == null) {
            snapshot = new ReferenceDataResponse(activityTypes(), causeTypes(),
                    physicalLevels(), reportReasons());
            cached = snapshot;
        }
        return snapshot;
    }

    @Transactional(readOnly = true)
    public List<ActivityTypeDto> activityTypes() {
        return activityTypeRepository.findByActiveTrueOrderBySortOrderAsc().stream()
                .map(ReferenceDataService::toDto).toList();
    }

    @Transactional(readOnly = true)
    public List<CauseTypeDto> causeTypes() {
        return causeTypeRepository.findByActiveTrueOrderBySortOrderAsc().stream()
                .map(ReferenceDataService::toDto).toList();
    }

    @Transactional(readOnly = true)
    public List<PhysicalLevelDto> physicalLevels() {
        return physicalLevelRepository.findAllByOrderBySortOrderAsc().stream()
                .map(ReferenceDataService::toDto).toList();
    }

    @Transactional(readOnly = true)
    public List<ReportReasonDto> reportReasons() {
        return reportReasonRepository.findByActiveTrueOrderBySortOrderAsc().stream()
                .map(ReferenceDataService::toDto).toList();
    }

    /** Resolves activity type ids, rejecting any that do not exist. */
    @Transactional(readOnly = true)
    public Set<ActivityType> resolveActivityTypes(Collection<UUID> ids) {
        Set<ActivityType> resolved = new LinkedHashSet<>(activityTypeRepository.findAllById(ids));
        if (resolved.size() != Set.copyOf(ids).size()) {
            throw ApiException.badRequest("reference.unknown_activity_type",
                    "One or more selected activity types do not exist");
        }
        return resolved;
    }

    @Transactional(readOnly = true)
    public Set<CauseType> resolveCauseTypes(Collection<UUID> ids) {
        Set<CauseType> resolved = new LinkedHashSet<>(causeTypeRepository.findAllById(ids));
        if (resolved.size() != Set.copyOf(ids).size()) {
            throw ApiException.badRequest("reference.unknown_cause_type",
                    "One or more selected causes do not exist");
        }
        return resolved;
    }

    @Transactional(readOnly = true)
    public PhysicalLevel resolvePhysicalLevel(String code) {
        return physicalLevelRepository.findById(code)
                .orElseThrow(() -> ApiException.badRequest("reference.unknown_physical_level",
                        "That physical activity level does not exist"));
    }

    @Transactional(readOnly = true)
    public ReportReason resolveReportReason(String code) {
        return reportReasonRepository.findById(code)
                .orElseThrow(() -> ApiException.badRequest("reference.unknown_report_reason",
                        "That report reason does not exist"));
    }

    public static ActivityTypeDto toDto(ActivityType type) {
        return new ActivityTypeDto(type.getId(), type.getCode(), type.getLabel(), type.getDescription());
    }

    public static CauseTypeDto toDto(CauseType type) {
        return new CauseTypeDto(type.getId(), type.getCode(), type.getLabel(), type.getDescription());
    }

    public static PhysicalLevelDto toDto(PhysicalLevel level) {
        return new PhysicalLevelDto(level.getCode(), level.getLabel(), level.getDescription());
    }

    public static ReportReasonDto toDto(ReportReason reason) {
        return new ReportReasonDto(reason.getCode(), reason.getLabel(), reason.getDescription());
    }
}
