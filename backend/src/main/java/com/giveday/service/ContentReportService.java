package com.giveday.service;

import com.giveday.domain.AppUser;
import com.giveday.domain.ContentReport;
import com.giveday.domain.ReportEntityType;
import com.giveday.domain.ReportStatus;
import com.giveday.dto.ContentReportRequest;
import com.giveday.dto.ContentReportResponse;
import com.giveday.dto.PageResponse;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.AvailabilityPostRepository;
import com.giveday.repository.ContentReportRepository;
import com.giveday.repository.MessageRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.repository.ReviewRepository;
import com.giveday.security.RateLimiter;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

/**
 * User reports against another piece of content, identified generically by
 * {@code entityType} + {@code entityId} so one mechanism covers organisations, opportunities,
 * availability posts, reviews, messages and users alike.
 */
@Service
public class ContentReportService {

    private final ContentReportRepository reportRepository;
    private final AppUserRepository userRepository;
    private final OrganisationRepository organisationRepository;
    private final OpportunityRepository opportunityRepository;
    private final AvailabilityPostRepository availabilityPostRepository;
    private final ReviewRepository reviewRepository;
    private final MessageRepository messageRepository;
    private final ReferenceDataService referenceData;
    private final RateLimiter rateLimiter;
    private final Clock clock;

    public ContentReportService(ContentReportRepository reportRepository,
                                AppUserRepository userRepository,
                                OrganisationRepository organisationRepository,
                                OpportunityRepository opportunityRepository,
                                AvailabilityPostRepository availabilityPostRepository,
                                ReviewRepository reviewRepository,
                                MessageRepository messageRepository,
                                ReferenceDataService referenceData,
                                RateLimiter rateLimiter,
                                Clock clock) {
        this.reportRepository = reportRepository;
        this.userRepository = userRepository;
        this.organisationRepository = organisationRepository;
        this.opportunityRepository = opportunityRepository;
        this.availabilityPostRepository = availabilityPostRepository;
        this.reviewRepository = reviewRepository;
        this.messageRepository = messageRepository;
        this.referenceData = referenceData;
        this.rateLimiter = rateLimiter;
        this.clock = clock;
    }

    @Transactional
    public ContentReportResponse create(UUID userId, ContentReportRequest request) {
        rateLimiter.checkReport(userId.toString());

        if (!entityExists(request.entityType(), request.entityId())) {
            throw ApiException.notFound("The reported content");
        }
        if (reportRepository.existsByReporterIdAndEntityTypeAndEntityIdAndStatus(
                userId, request.entityType(), request.entityId(), ReportStatus.OPEN)) {
            throw ApiException.conflict("report.already_open",
                    "You already have an open report for this");
        }

        AppUser reporter = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account"));

        ContentReport report = new ContentReport();
        report.setReporter(reporter);
        report.setEntityType(request.entityType());
        report.setEntityId(request.entityId());
        report.setReason(referenceData.resolveReportReason(request.reasonCode()));
        report.setDetails(blankToNull(request.details()));
        report.setStatus(ReportStatus.OPEN);
        reportRepository.save(report);

        return toResponse(report);
    }

    @Transactional(readOnly = true)
    public PageResponse<ContentReportResponse> listMine(UUID userId, Pageable pageable) {
        return PageResponse.of(reportRepository.findByReporterIdOrderByCreatedAtDesc(userId, pageable),
                this::toResponse);
    }

    /**
     * The admin transition: OPEN -> INVESTIGATING -> ACTIONED|DISMISSED. Called by the
     * admin area, which owns the moderation queue.
     */
    @Transactional
    public ContentReportResponse applyDecision(UUID adminUserId, UUID reportId, ReportStatus newStatus,
                                               String adminNotes) {
        ContentReport report = reportRepository.findById(reportId)
                .orElseThrow(() -> ApiException.notFound("Report"));

        report.setStatus(newStatus);
        report.setAdminNotes(blankToNull(adminNotes));
        if (newStatus == ReportStatus.ACTIONED || newStatus == ReportStatus.DISMISSED) {
            report.setHandledBy(userRepository.getReferenceById(adminUserId));
            report.setHandledAt(Instant.now(clock));
        }
        return toResponse(report);
    }

    private boolean entityExists(ReportEntityType type, UUID id) {
        return switch (type) {
            case ORGANISATION -> organisationRepository.existsById(id);
            case OPPORTUNITY -> opportunityRepository.existsById(id);
            case AVAILABILITY_POST -> availabilityPostRepository.existsById(id);
            case REVIEW -> reviewRepository.existsById(id);
            case MESSAGE -> messageRepository.existsById(id);
            case USER -> userRepository.existsById(id);
        };
    }

    private ContentReportResponse toResponse(ContentReport report) {
        return new ContentReportResponse(
                report.getId(),
                report.getEntityType(),
                report.getEntityId(),
                report.getReason().getCode(),
                report.getReason().getLabel(),
                report.getDetails(),
                report.getStatus(),
                report.getAdminNotes(),
                report.getHandledAt(),
                report.getCreatedAt());
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
