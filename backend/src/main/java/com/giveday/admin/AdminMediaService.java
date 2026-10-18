package com.giveday.admin;

import com.giveday.domain.MediaAsset;
import com.giveday.domain.MediaModerationStatus;
import com.giveday.domain.ModerationActionType;
import com.giveday.dto.AdminMediaResponse;
import com.giveday.dto.PageResponse;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.notification.NotificationType;
import com.giveday.repository.MediaAssetRepository;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * Media moderation has no other owner in this codebase, so both the queue and the
 * approve/reject decision live here.
 */
@Service
public class AdminMediaService {

    private final MediaAssetRepository mediaAssetRepository;
    private final ModerationAudit moderationAudit;
    private final NotificationDispatcher notifications;

    public AdminMediaService(MediaAssetRepository mediaAssetRepository,
                             ModerationAudit moderationAudit,
                             NotificationDispatcher notifications) {
        this.mediaAssetRepository = mediaAssetRepository;
        this.moderationAudit = moderationAudit;
        this.notifications = notifications;
    }

    @Transactional(readOnly = true)
    public PageResponse<AdminMediaResponse> search(MediaModerationStatus status, Pageable pageable) {
        MediaModerationStatus effective = status == null ? MediaModerationStatus.PENDING_APPROVAL : status;
        Page<MediaAsset> page = mediaAssetRepository.findByModerationStatus(effective, pageable);
        return PageResponse.of(page, this::toResponse);
    }

    @Transactional
    public AdminMediaResponse decide(UUID adminUserId, UUID mediaId, ModerationActionType action, String reason) {
        ModerationReasonPolicy.require(action, reason);
        MediaAsset media = mediaAssetRepository.findById(mediaId)
                .orElseThrow(() -> ApiException.notFound("Media"));
        MediaModerationStatus previous = media.getModerationStatus();
        MediaModerationStatus next = switch (action) {
            case APPROVE -> MediaModerationStatus.APPROVED;
            case REJECT -> MediaModerationStatus.REJECTED;
            case REQUEST_CHANGES, SUSPEND, ARCHIVE, RESTORE, GRANT_ROLE, REVOKE_ROLE -> throw ApiException.badRequest(
                    "moderation.unsupported_action", "Media can only be approved or rejected");
        };

        media.setModerationStatus(next);
        media.setModerationReason(reason);

        moderationAudit.record(adminUserId, "MEDIA_ASSET", mediaId, action, previous.name(), next.name(), reason);

        if (media.getUploadedBy() != null) {
            NotificationType type = action == ModerationActionType.APPROVE
                    ? NotificationType.MEDIA_APPROVED : NotificationType.MEDIA_REJECTED;
            String title = action == ModerationActionType.APPROVE
                    ? "Your uploaded image was approved" : "Your uploaded image was rejected";
            String body = (reason == null || reason.isBlank()) ? media.getOriginalFilename() : reason;
            notifications.dispatch(new NotificationDispatcher.Request(media.getUploadedBy().getId(), type, title,
                    body, null, "MEDIA_ASSET", media.getId()));
        }

        return toResponse(media);
    }

    private AdminMediaResponse toResponse(MediaAsset media) {
        return new AdminMediaResponse(
                media.getId(),
                "/api/media/" + media.getId() + "/thumbnail",
                media.getUploadedBy() == null ? null : media.getUploadedBy().getDisplayName(),
                media.getOriginalFilename(),
                media.getContentType(),
                media.getWidth(),
                media.getHeight(),
                media.getSizeBytes(),
                media.getModerationStatus(),
                media.getModerationReason(),
                media.getCreatedAt());
    }
}
