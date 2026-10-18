package com.giveday.service;

import com.giveday.domain.Notification;
import com.giveday.dto.NotificationResponse;
import com.giveday.dto.PageResponse;
import com.giveday.repository.NotificationRepository;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

/**
 * The read/write API over a user's own notifications.
 *
 * <p>This is a thin layer on {@link com.giveday.repository.NotificationRepository}: creating
 * a notification is {@link com.giveday.notification.NotificationDispatcher}'s job, not this
 * service's. Every operation here is scoped to the caller's own rows.
 */
@Service
public class NotificationService {

    private final NotificationRepository notificationRepository;
    private final Clock clock;

    public NotificationService(NotificationRepository notificationRepository, Clock clock) {
        this.notificationRepository = notificationRepository;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public PageResponse<NotificationResponse> list(UUID userId, boolean unreadOnly, Pageable pageable) {
        Page<Notification> page = unreadOnly
                ? notificationRepository.findByUserIdAndReadAtIsNullOrderByCreatedAtDesc(userId, pageable)
                : notificationRepository.findByUserIdOrderByCreatedAtDesc(userId, pageable);
        return PageResponse.of(page, this::toResponse);
    }

    @Transactional(readOnly = true)
    public long unreadCount(UUID userId) {
        return notificationRepository.countByUserIdAndReadAtIsNull(userId);
    }

    @Transactional
    public void markRead(UUID userId, UUID notificationId) {
        Notification notification = require(notificationId);
        requireOwner(notification, userId);
        if (notification.getReadAt() == null) {
            notification.setReadAt(Instant.now(clock));
        }
    }

    @Transactional
    public void markAllRead(UUID userId) {
        notificationRepository.markAllRead(userId, Instant.now(clock));
    }

    @Transactional
    public void delete(UUID userId, UUID notificationId) {
        Notification notification = require(notificationId);
        requireOwner(notification, userId);
        notificationRepository.delete(notification);
    }

    private Notification require(UUID notificationId) {
        return notificationRepository.findById(notificationId)
                .orElseThrow(() -> ApiException.notFound("Notification"));
    }

    private void requireOwner(Notification notification, UUID userId) {
        if (!notification.getUser().getId().equals(userId)) {
            throw ApiException.forbidden("This is not your notification");
        }
    }

    private NotificationResponse toResponse(Notification notification) {
        return new NotificationResponse(
                notification.getId(),
                notification.getType(),
                notification.getTitle(),
                notification.getBody(),
                notification.getLinkUrl(),
                notification.getEntityType(),
                notification.getEntityId(),
                notification.getReadAt(),
                notification.getCreatedAt());
    }
}
