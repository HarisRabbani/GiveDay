package com.giveday.admin;

import com.giveday.domain.AvailabilityPost;
import com.giveday.domain.AvailabilityPostStatus;
import com.giveday.domain.ModerationActionType;
import com.giveday.dto.AdminAvailabilityPostResponse;
import com.giveday.dto.PageResponse;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.notification.NotificationType;
import com.giveday.repository.AvailabilityPostRepository;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

/**
 * The admin availability post queue and its decisions.
 *
 * <p>There is no {@code AvailabilityPostService.applyModerationDecision} in this codebase
 * yet, so the transition itself lives here, mirroring
 * {@code OpportunityService.applyModerationDecision}.
 */
@Service
public class AdminAvailabilityPostService {

    private final AvailabilityPostRepository availabilityPostRepository;
    private final ModerationAudit moderationAudit;
    private final NotificationDispatcher notifications;
    private final Clock clock;

    public AdminAvailabilityPostService(AvailabilityPostRepository availabilityPostRepository,
                                        ModerationAudit moderationAudit,
                                        NotificationDispatcher notifications,
                                        Clock clock) {
        this.availabilityPostRepository = availabilityPostRepository;
        this.moderationAudit = moderationAudit;
        this.notifications = notifications;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public PageResponse<AdminAvailabilityPostResponse> search(AvailabilityPostStatus status, Pageable pageable) {
        AvailabilityPostStatus effective = status == null ? AvailabilityPostStatus.PENDING_APPROVAL : status;
        Page<AvailabilityPost> page = availabilityPostRepository.findByStatus(effective, pageable);
        return PageResponse.of(page, this::toResponse);
    }

    @Transactional(readOnly = true)
    public AdminAvailabilityPostResponse get(UUID availabilityPostId) {
        return toResponse(require(availabilityPostId));
    }

    @Transactional
    public AdminAvailabilityPostResponse decide(UUID adminUserId, UUID availabilityPostId,
                                                ModerationActionType action, String reason) {
        ModerationReasonPolicy.require(action, reason);
        AvailabilityPost post = require(availabilityPostId);
        AvailabilityPostStatus previous = post.getStatus();
        AvailabilityPostStatus next = switch (action) {
            case APPROVE -> AvailabilityPostStatus.APPROVED;
            case REJECT -> AvailabilityPostStatus.REJECTED;
            case REQUEST_CHANGES -> AvailabilityPostStatus.CHANGES_REQUESTED;
            case SUSPEND -> AvailabilityPostStatus.SUSPENDED;
            case ARCHIVE, RESTORE, GRANT_ROLE, REVOKE_ROLE -> throw ApiException.badRequest("moderation.unsupported_action",
                    "This action is not available for availability posts");
        };

        requireModeratable(action, previous);

        post.setStatus(next);
        post.setModerationReason(reason);
        if (next == AvailabilityPostStatus.APPROVED && post.getApprovedAt() == null) {
            post.setApprovedAt(Instant.now(clock));
        }

        moderationAudit.record(adminUserId, "AVAILABILITY_POST", availabilityPostId, action,
                previous.name(), next.name(), reason);
        notifyCreator(post, action, reason);

        return toResponse(post);
    }

    /**
     * A review decision only makes sense on a post its author actually submitted.
     * Approving a DRAFT would publish someone's unfinished post - including where and
     * when they are available - to verified organisations without them asking.
     * Suspend stays unconstrained: it is a corrective action on a live post.
     */
    private void requireModeratable(ModerationActionType action, AvailabilityPostStatus current) {
        boolean review = action == ModerationActionType.APPROVE
                || action == ModerationActionType.REJECT
                || action == ModerationActionType.REQUEST_CHANGES;
        if (review && current != AvailabilityPostStatus.PENDING_APPROVAL) {
            throw ApiException.conflict("availability_post.not_pending_approval",
                    "Only an availability post submitted for approval can be approved, "
                            + "rejected or sent back for changes");
        }
    }

    private void notifyCreator(AvailabilityPost post, ModerationActionType action, String reason) {
        NotificationType type = switch (action) {
            case APPROVE -> NotificationType.AVAILABILITY_POST_APPROVED;
            case REJECT -> NotificationType.AVAILABILITY_POST_REJECTED;
            case REQUEST_CHANGES -> NotificationType.AVAILABILITY_POST_CHANGES_REQUESTED;
            case SUSPEND -> NotificationType.AVAILABILITY_POST_SUSPENDED;
            case ARCHIVE, RESTORE, GRANT_ROLE, REVOKE_ROLE -> throw ApiException.badRequest("moderation.unsupported_action",
                    "This action is not available for availability posts");
        };
        String title = switch (action) {
            case APPROVE -> "Your availability post is live";
            case REJECT -> "Your availability post was not approved";
            case REQUEST_CHANGES -> "Changes requested on your availability post";
            case SUSPEND -> "Your availability post has been suspended";
            case ARCHIVE, RESTORE, GRANT_ROLE, REVOKE_ROLE -> throw ApiException.badRequest("moderation.unsupported_action",
                    "This action is not available for availability posts");
        };
        String body = (reason == null || reason.isBlank()) ? post.getLocationLabel()
                : post.getLocationLabel() + " - " + reason;

        notifications.dispatch(new NotificationDispatcher.Request(post.getCreator().getId(), type, title, body,
                "/availability-posts/" + post.getId(), "AVAILABILITY_POST", post.getId()));
    }

    private AdminAvailabilityPostResponse toResponse(AvailabilityPost post) {
        return new AdminAvailabilityPostResponse(
                post.getId(),
                post.getPostType(),
                post.getVolunteerCount(),
                post.getLocationLabel(),
                post.getPostcodeArea(),
                post.getLatitude(),
                post.getLongitude(),
                post.getTravelRadiusKm(),
                post.getAvailableFrom(),
                post.getAvailableTo(),
                post.getEarliestStartTime(),
                post.getLatestFinishTime(),
                post.getBudgetPreference(),
                post.getEnvironmentPreference(),
                post.getPhysicalPreference(),
                post.getIntroduction(),
                post.getContactPreference(),
                post.getExpiresAt(),
                post.getStatus(),
                post.getModerationReason(),
                post.getSubmittedAt(),
                post.getApprovedAt(),
                post.getCreator().getDisplayName(),
                post.getCreatedAt());
    }

    private AvailabilityPost require(UUID availabilityPostId) {
        return availabilityPostRepository.findDetailById(availabilityPostId)
                .orElseThrow(() -> ApiException.notFound("Availability post"));
    }
}
