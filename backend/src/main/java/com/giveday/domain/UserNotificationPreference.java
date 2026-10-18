package com.giveday.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.MapsId;
import jakarta.persistence.OneToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * One-to-one extension of {@link AppUser}, keyed by the same {@code user_id}.
 * Uses {@code @MapsId} rather than {@link BaseEntity} because the primary key is
 * the foreign key, not an independently generated {@code uuid}.
 */
@Entity
@Table(name = "user_notification_preference")
public class UserNotificationPreference {

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @OneToOne(fetch = FetchType.LAZY)
    @MapsId
    @JoinColumn(name = "user_id")
    private AppUser user;

    @Column(name = "email_enabled", nullable = false)
    private boolean emailEnabled = true;

    @Column(name = "email_bookings", nullable = false)
    private boolean emailBookings = true;

    @Column(name = "email_messages", nullable = false)
    private boolean emailMessages = true;

    @Column(name = "email_invitations", nullable = false)
    private boolean emailInvitations = true;

    @Column(name = "email_saved_searches", nullable = false)
    private boolean emailSavedSearches = true;

    @Column(name = "email_reminders", nullable = false)
    private boolean emailReminders = true;

    @Column(name = "email_moderation", nullable = false)
    private boolean emailModeration = true;

    @Column(name = "email_reviews", nullable = false)
    private boolean emailReviews = true;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    @Column(name = "version", nullable = false)
    private long version;

    @PrePersist
    @PreUpdate
    protected void stampUpdated() {
        updatedAt = Instant.now();
    }

    public UUID getUserId() {
        return userId;
    }

    public AppUser getUser() {
        return user;
    }

    public void setUser(AppUser user) {
        this.user = user;
    }

    public boolean isEmailEnabled() {
        return emailEnabled;
    }

    public void setEmailEnabled(boolean emailEnabled) {
        this.emailEnabled = emailEnabled;
    }

    public boolean isEmailBookings() {
        return emailBookings;
    }

    public void setEmailBookings(boolean emailBookings) {
        this.emailBookings = emailBookings;
    }

    public boolean isEmailMessages() {
        return emailMessages;
    }

    public void setEmailMessages(boolean emailMessages) {
        this.emailMessages = emailMessages;
    }

    public boolean isEmailInvitations() {
        return emailInvitations;
    }

    public void setEmailInvitations(boolean emailInvitations) {
        this.emailInvitations = emailInvitations;
    }

    public boolean isEmailSavedSearches() {
        return emailSavedSearches;
    }

    public void setEmailSavedSearches(boolean emailSavedSearches) {
        this.emailSavedSearches = emailSavedSearches;
    }

    public boolean isEmailReminders() {
        return emailReminders;
    }

    public void setEmailReminders(boolean emailReminders) {
        this.emailReminders = emailReminders;
    }

    public boolean isEmailModeration() {
        return emailModeration;
    }

    public void setEmailModeration(boolean emailModeration) {
        this.emailModeration = emailModeration;
    }

    public boolean isEmailReviews() {
        return emailReviews;
    }

    public void setEmailReviews(boolean emailReviews) {
        this.emailReviews = emailReviews;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }

    public long getVersion() {
        return version;
    }

    public void setVersion(long version) {
        this.version = version;
    }

    @Override
    public boolean equals(Object other) {
        if (this == other) {
            return true;
        }
        if (!(other instanceof UserNotificationPreference that)) {
            return false;
        }
        return userId != null && Objects.equals(userId, that.userId);
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
