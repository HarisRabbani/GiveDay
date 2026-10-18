package com.giveday.notification;

import java.util.UUID;

/**
 * The single entry point other services use to tell a user something happened.
 *
 * <p>Deliberately expressed in terms of identifiers rather than entities, so any service
 * can depend on it without coupling to another area's object graph. The implementation
 * creates the in-app notification and, when the recipient's preferences allow it, sends
 * the corresponding email.
 */
public interface NotificationDispatcher {

    /** Describes one notification to raise. */
    record Request(
            UUID recipientUserId,
            NotificationType type,
            String title,
            String body,
            String linkPath,
            String entityType,
            UUID entityId) {

        public static Request of(UUID recipientUserId, NotificationType type, String title,
                                 String body, String linkPath) {
            return new Request(recipientUserId, type, title, body, linkPath, null, null);
        }

        public Request about(String entityType, UUID entityId) {
            return new Request(recipientUserId, type, title, body, linkPath, entityType, entityId);
        }
    }

    /**
     * Creates the in-app notification and sends the matching email when enabled.
     * Email failure never fails the caller's transaction.
     */
    void dispatch(Request request);

    /**
     * Sends a templated email without creating an in-app notification. Used for account
     * flows such as email verification and password reset, which are not "notifications"
     * the user manages in their inbox.
     */
    void sendTransactionalEmail(String toAddress, String subject, String templateName,
                                java.util.Map<String, Object> model);
}
