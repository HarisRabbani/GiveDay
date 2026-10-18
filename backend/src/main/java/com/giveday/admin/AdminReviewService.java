package com.giveday.admin;

import com.giveday.domain.ModerationActionType;
import com.giveday.domain.ReportEntityType;
import com.giveday.domain.Review;
import com.giveday.domain.ReviewStatus;
import com.giveday.dto.AdminReviewResponse;
import com.giveday.dto.PageResponse;
import com.giveday.repository.ContentReportRepository;
import com.giveday.repository.ReviewRepository;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * The admin review queue and its decisions.
 *
 * <p>There is no {@code ReviewService.applyModerationDecision} in this codebase yet, so the
 * transition itself lives here. {@code review.status} has no ARCHIVE state to match
 * {@link ModerationActionType} directly, so "remove" is recorded as an {@code ARCHIVE}
 * moderation action — taking the review permanently out of circulation, the same way
 * archiving does elsewhere.
 */
@Service
public class AdminReviewService {

    private final ReviewRepository reviewRepository;
    private final ContentReportRepository contentReportRepository;
    private final ModerationAudit moderationAudit;

    public AdminReviewService(ReviewRepository reviewRepository,
                              ContentReportRepository contentReportRepository,
                              ModerationAudit moderationAudit) {
        this.reviewRepository = reviewRepository;
        this.contentReportRepository = contentReportRepository;
        this.moderationAudit = moderationAudit;
    }

    @Transactional(readOnly = true)
    public PageResponse<AdminReviewResponse> search(ReviewStatus status, boolean reportedOnly, Pageable pageable) {
        Page<Review> page = reviewRepository.searchForAdmin(status, reportedOnly, pageable);
        return PageResponse.of(page, this::toResponse);
    }

    @Transactional
    public AdminReviewResponse suspend(UUID adminUserId, UUID reviewId, String reason) {
        return decide(adminUserId, reviewId, ModerationActionType.SUSPEND, ReviewStatus.SUSPENDED, reason);
    }

    @Transactional
    public AdminReviewResponse restore(UUID adminUserId, UUID reviewId, String reason) {
        return decide(adminUserId, reviewId, ModerationActionType.RESTORE, ReviewStatus.PUBLISHED, reason);
    }

    @Transactional
    public AdminReviewResponse remove(UUID adminUserId, UUID reviewId, String reason) {
        return decide(adminUserId, reviewId, ModerationActionType.ARCHIVE, ReviewStatus.REMOVED, reason);
    }

    private AdminReviewResponse decide(UUID adminUserId, UUID reviewId, ModerationActionType action,
                                       ReviewStatus next, String reason) {
        ModerationReasonPolicy.require(action, reason);
        Review review = reviewRepository.findById(reviewId)
                .orElseThrow(() -> ApiException.notFound("Review"));
        ReviewStatus previous = review.getStatus();
        review.setStatus(next);
        review.setModerationReason(reason);

        moderationAudit.record(adminUserId, "REVIEW", reviewId, action, previous.name(), next.name(), reason);

        return toResponse(review);
    }

    private AdminReviewResponse toResponse(Review review) {
        boolean reported = contentReportRepository.existsByEntityTypeAndEntityId(
                ReportEntityType.REVIEW, review.getId());
        return new AdminReviewResponse(
                review.getId(),
                review.getBooking().getId(),
                review.getDirection(),
                review.getAuthor().getDisplayName(),
                review.getOrganisation().getName(),
                review.getOpportunity().getTitle(),
                review.getSubject() == null ? null : review.getSubject().getDisplayName(),
                review.getOverallRating(),
                review.getCommunicationRating(),
                review.getOrganisationRating(),
                review.getAccuracyRating(),
                review.getReliabilityRating(),
                review.getPreparednessRating(),
                review.getComment(),
                review.getStatus(),
                review.getModerationReason(),
                reported,
                review.getCreatedAt());
    }
}
