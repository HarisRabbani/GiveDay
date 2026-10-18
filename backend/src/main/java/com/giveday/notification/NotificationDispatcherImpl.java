package com.giveday.notification;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.AppUser;
import com.giveday.domain.Notification;
import com.giveday.domain.UserNotificationPreference;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.NotificationRepository;
import com.giveday.repository.UserNotificationPreferenceRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Creates in-app notifications and, where the recipient's preferences allow, the matching
 * email.
 *
 * <p>The in-app notification is the source of truth and is written in the caller's
 * transaction. The email is best-effort and is sent after the row is persisted; a mail
 * failure is logged, never propagated.
 */
@Service
public class NotificationDispatcherImpl implements NotificationDispatcher {

    private static final Logger log = LoggerFactory.getLogger(NotificationDispatcherImpl.class);

    private final NotificationRepository notificationRepository;
    private final AppUserRepository userRepository;
    private final UserNotificationPreferenceRepository preferenceRepository;
    private final EmailSender emailSender;
    private final GiveDayProperties properties;

    public NotificationDispatcherImpl(NotificationRepository notificationRepository,
                                      AppUserRepository userRepository,
                                      UserNotificationPreferenceRepository preferenceRepository,
                                      EmailSender emailSender,
                                      GiveDayProperties properties) {
        this.notificationRepository = notificationRepository;
        this.userRepository = userRepository;
        this.preferenceRepository = preferenceRepository;
        this.emailSender = emailSender;
        this.properties = properties;
    }

    @Override
    @Transactional
    public void dispatch(Request request) {
        Optional<AppUser> recipient = userRepository.findById(request.recipientUserId());
        if (recipient.isEmpty()) {
            log.warn("Skipping notification for an unknown user");
            return;
        }
        AppUser user = recipient.get();

        Notification notification = new Notification();
        notification.setUser(user);
        notification.setType(request.type().name());
        notification.setTitle(request.title());
        notification.setBody(request.body());
        notification.setLinkUrl(request.linkPath());
        notification.setEntityType(request.entityType());
        notification.setEntityId(request.entityId());
        notificationRepository.save(notification);

        if (shouldEmail(user, request.type())) {
            sendNotificationEmail(user, request);
        }
    }

    @Override
    @Transactional(propagation = Propagation.SUPPORTS)
    public void sendTransactionalEmail(String toAddress, String subject, String templateName,
                                       Map<String, Object> model) {
        emailSender.send(toAddress, subject, templateName, model);
    }

    /**
     * An anonymised or disabled account is never emailed, the master switch wins, and the
     * per-category flag decides the rest.
     */
    private boolean shouldEmail(AppUser user, NotificationType type) {
        if (user.getAnonymisedAt() != null || user.getEmail() == null
                || user.getEmail().endsWith("@deleted.invalid")) {
            return false;
        }
        UserNotificationPreference preference = preferenceRepository.findById(user.getId()).orElse(null);
        if (preference == null) {
            // No stored preferences yet: default to sending, matching the column defaults.
            return true;
        }
        if (!preference.isEmailEnabled()) {
            return false;
        }
        return switch (type.emailCategory()) {
            case BOOKINGS -> preference.isEmailBookings();
            case MESSAGES -> preference.isEmailMessages();
            case INVITATIONS -> preference.isEmailInvitations();
            case SAVED_SEARCHES -> preference.isEmailSavedSearches();
            case REMINDERS -> preference.isEmailReminders();
            case MODERATION -> preference.isEmailModeration();
            case REVIEWS -> preference.isEmailReviews();
        };
    }

    private void sendNotificationEmail(AppUser user, Request request) {
        Map<String, Object> model = new LinkedHashMap<>();
        model.put("heading", request.title());
        model.put("paragraphs", request.body() == null || request.body().isBlank()
                ? List.of() : List.of(request.body()));
        if (request.linkPath() != null && !request.linkPath().isBlank()) {
            model.put("actionUrl", absoluteUrl(request.linkPath()));
            model.put("actionLabel", "View in GiveDay");
        }
        emailSender.send(user.getEmail(), request.title(), "notification", model);
    }

    private String absoluteUrl(String path) {
        String base = properties.appUrl();
        if (path.startsWith("http://") || path.startsWith("https://")) {
            return path;
        }
        String trimmedBase = base.endsWith("/") ? base.substring(0, base.length() - 1) : base;
        String trimmedPath = path.startsWith("/") ? path : "/" + path;
        return trimmedBase + trimmedPath;
    }

    /** Convenience for the common case of notifying several users about the same thing. */
    @Transactional
    public void dispatchAll(List<UUID> recipientUserIds, NotificationType type, String title,
                            String body, String linkPath, String entityType, UUID entityId) {
        for (UUID userId : recipientUserIds) {
            dispatch(new Request(userId, type, title, body, linkPath, entityType, entityId));
        }
    }
}
