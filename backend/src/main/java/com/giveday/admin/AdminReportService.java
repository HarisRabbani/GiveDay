package com.giveday.admin;

import com.giveday.domain.AppUser;
import com.giveday.domain.AvailabilityPost;
import com.giveday.domain.ContentReport;
import com.giveday.domain.Opportunity;
import com.giveday.domain.Organisation;
import com.giveday.domain.ReportEntityType;
import com.giveday.domain.ReportStatus;
import com.giveday.domain.Review;
import com.giveday.dto.AdminReportResponse;
import com.giveday.dto.PageResponse;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.AvailabilityPostRepository;
import com.giveday.repository.ContentReportRepository;
import com.giveday.repository.MessageRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.repository.ReviewRepository;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;

/**
 * The report queue. A report's status change is not a {@code ModerationActionType} decision
 * on the reported content itself (the admin may separately approve, suspend, etc. the
 * underlying entity through its own queue) — it is bookkeeping on the report, so it updates
 * {@code content_report} directly rather than going through {@link ModerationAudit}.
 */
@Service
public class AdminReportService {

    private static final Set<ReportStatus> OPEN_STATUSES = Set.of(ReportStatus.OPEN, ReportStatus.INVESTIGATING);

    private final ContentReportRepository contentReportRepository;
    private final OrganisationRepository organisationRepository;
    private final OpportunityRepository opportunityRepository;
    private final AvailabilityPostRepository availabilityPostRepository;
    private final ReviewRepository reviewRepository;
    private final MessageRepository messageRepository;
    private final AppUserRepository userRepository;
    private final Clock clock;

    public AdminReportService(ContentReportRepository contentReportRepository,
                              OrganisationRepository organisationRepository,
                              OpportunityRepository opportunityRepository,
                              AvailabilityPostRepository availabilityPostRepository,
                              ReviewRepository reviewRepository,
                              MessageRepository messageRepository,
                              AppUserRepository userRepository,
                              Clock clock) {
        this.contentReportRepository = contentReportRepository;
        this.organisationRepository = organisationRepository;
        this.opportunityRepository = opportunityRepository;
        this.availabilityPostRepository = availabilityPostRepository;
        this.reviewRepository = reviewRepository;
        this.messageRepository = messageRepository;
        this.userRepository = userRepository;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public PageResponse<AdminReportResponse> search(ReportStatus status, Pageable pageable) {
        Page<ContentReport> page = status == null
                ? contentReportRepository.findByStatusInOrderByCreatedAtDesc(OPEN_STATUSES, pageable)
                : contentReportRepository.findByStatusOrderByCreatedAtDesc(status, pageable);
        return PageResponse.of(page, this::toResponse);
    }

    @Transactional(readOnly = true)
    public AdminReportResponse get(UUID reportId) {
        return toResponse(require(reportId));
    }

    @Transactional
    public AdminReportResponse updateStatus(UUID adminUserId, UUID reportId, ReportStatus status,
                                            String adminNotes) {
        ContentReport report = require(reportId);
        report.setStatus(status);
        if (adminNotes != null) {
            report.setAdminNotes(adminNotes);
        }
        AppUser admin = userRepository.findById(adminUserId)
                .orElseThrow(() -> ApiException.notFound("Administrator"));
        report.setHandledBy(admin);
        report.setHandledAt(Instant.now(clock));
        return toResponse(report);
    }

    private AdminReportResponse toResponse(ContentReport report) {
        return new AdminReportResponse(
                report.getId(),
                report.getEntityType(),
                report.getEntityId(),
                summarise(report.getEntityType(), report.getEntityId()),
                report.getReason().getCode(),
                report.getReason().getLabel(),
                report.getDetails(),
                report.getReporter().getDisplayName(),
                report.getStatus(),
                report.getAdminNotes(),
                report.getHandledBy() == null ? null : report.getHandledBy().getDisplayName(),
                report.getHandledAt(),
                report.getCreatedAt());
    }

    /** A short, human-readable description of whatever was reported, resolved from its type and id. */
    private String summarise(ReportEntityType entityType, UUID entityId) {
        return switch (entityType) {
            case ORGANISATION -> organisationRepository.findById(entityId)
                    .map(Organisation::getName)
                    .orElse("Organisation (no longer exists)");
            case OPPORTUNITY -> opportunityRepository.findById(entityId)
                    .map(Opportunity::getTitle)
                    .orElse("Opportunity (no longer exists)");
            case AVAILABILITY_POST -> availabilityPostRepository.findById(entityId)
                    .map(this::summariseAvailabilityPost)
                    .orElse("Availability post (no longer exists)");
            case REVIEW -> reviewRepository.findById(entityId)
                    .map(this::summariseReview)
                    .orElse("Review (no longer exists)");
            case MESSAGE -> messageRepository.findById(entityId)
                    .map(message -> truncate(message.getBody()))
                    .orElse("Message (no longer exists)");
            case USER -> userRepository.findById(entityId)
                    .map(AppUser::getDisplayName)
                    .orElse("User (no longer exists)");
        };
    }

    private String summariseAvailabilityPost(AvailabilityPost post) {
        return post.getLocationLabel() + " (by " + post.getCreator().getDisplayName() + ")";
    }

    private String summariseReview(Review review) {
        String by = review.getAuthor().getDisplayName();
        return review.getComment() == null || review.getComment().isBlank()
                ? "Review by " + by
                : "Review by " + by + ": " + truncate(review.getComment());
    }

    private String truncate(String text) {
        if (text == null) {
            return "";
        }
        return text.length() > 140 ? text.substring(0, 140) + "..." : text;
    }

    private ContentReport require(UUID reportId) {
        return contentReportRepository.findById(reportId)
                .orElseThrow(() -> ApiException.notFound("Report"));
    }
}
