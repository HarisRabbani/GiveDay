package com.giveday.notification;

/**
 * Every event GiveDay notifies a user about.
 *
 * <p>Each constant carries the preference flag that governs whether a matching email is
 * sent. In-app notifications are always created; email delivery is opt-out per category.
 */
public enum NotificationType {

    ORGANISATION_APPLICATION_APPROVED(EmailCategory.MODERATION),
    ORGANISATION_APPLICATION_REJECTED(EmailCategory.MODERATION),
    ORGANISATION_CHANGES_REQUESTED(EmailCategory.MODERATION),
    ORGANISATION_SUSPENDED(EmailCategory.MODERATION),

    OPPORTUNITY_APPROVED(EmailCategory.MODERATION),
    OPPORTUNITY_REJECTED(EmailCategory.MODERATION),
    OPPORTUNITY_CHANGES_REQUESTED(EmailCategory.MODERATION),
    OPPORTUNITY_SUSPENDED(EmailCategory.MODERATION),
    OPPORTUNITY_NEEDS_RECONFIRMATION(EmailCategory.MODERATION),
    OPPORTUNITY_FRESHNESS_REMINDER(EmailCategory.MODERATION),

    AVAILABILITY_POST_APPROVED(EmailCategory.MODERATION),
    AVAILABILITY_POST_REJECTED(EmailCategory.MODERATION),
    AVAILABILITY_POST_CHANGES_REQUESTED(EmailCategory.MODERATION),
    AVAILABILITY_POST_SUSPENDED(EmailCategory.MODERATION),

    MEDIA_APPROVED(EmailCategory.MODERATION),
    MEDIA_REJECTED(EmailCategory.MODERATION),

    BOOKING_REQUESTED(EmailCategory.BOOKINGS),
    BOOKING_ACCEPTED(EmailCategory.BOOKINGS),
    BOOKING_DECLINED(EmailCategory.BOOKINGS),
    BOOKING_CANCELLED(EmailCategory.BOOKINGS),
    BOOKING_WITHDRAWN(EmailCategory.BOOKINGS),
    BOOKING_COMPLETED(EmailCategory.BOOKINGS),
    WAITLIST_SPACE_AVAILABLE(EmailCategory.BOOKINGS),

    BOOKING_REMINDER(EmailCategory.REMINDERS),

    INVITATION_RECEIVED(EmailCategory.INVITATIONS),
    INVITATION_ACCEPTED(EmailCategory.INVITATIONS),
    INVITATION_DECLINED(EmailCategory.INVITATIONS),
    INVITATION_EXPIRED(EmailCategory.INVITATIONS),

    MESSAGE_RECEIVED(EmailCategory.MESSAGES),

    SAVED_SEARCH_MATCH(EmailCategory.SAVED_SEARCHES),

    REVIEW_REQUESTED(EmailCategory.REVIEWS),
    REVIEW_RECEIVED(EmailCategory.REVIEWS),

    ACCOUNT_SUSPENDED(EmailCategory.MODERATION),
    ACCOUNT_REACTIVATED(EmailCategory.MODERATION),
    REPORT_ACTIONED(EmailCategory.MODERATION);

    /** Maps onto the boolean columns of {@code user_notification_preference}. */
    public enum EmailCategory {
        BOOKINGS,
        MESSAGES,
        INVITATIONS,
        SAVED_SEARCHES,
        REMINDERS,
        MODERATION,
        REVIEWS
    }

    private final EmailCategory emailCategory;

    NotificationType(EmailCategory emailCategory) {
        this.emailCategory = emailCategory;
    }

    public EmailCategory emailCategory() {
        return emailCategory;
    }
}
