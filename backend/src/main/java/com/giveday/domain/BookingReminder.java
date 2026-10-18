package com.giveday.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.time.Instant;

/** Records that a particular reminder has already been sent for a booking, to avoid duplicates. */
@Entity
@Table(name = "booking_reminder",
        uniqueConstraints = @UniqueConstraint(name = "ux_booking_reminder", columnNames = {"booking_id", "reminder_kind"}))
public class BookingReminder extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "booking_id", nullable = false)
    private Booking booking;

    @Column(name = "reminder_kind", nullable = false, length = 32)
    private String reminderKind;

    @Column(name = "sent_at", nullable = false)
    private Instant sentAt;

    @PrePersist
    protected void stampSent() {
        if (sentAt == null) {
            sentAt = Instant.now();
        }
    }

    public Booking getBooking() {
        return booking;
    }

    public void setBooking(Booking booking) {
        this.booking = booking;
    }

    public String getReminderKind() {
        return reminderKind;
    }

    public void setReminderKind(String reminderKind) {
        this.reminderKind = reminderKind;
    }

    public Instant getSentAt() {
        return sentAt;
    }

    public void setSentAt(Instant sentAt) {
        this.sentAt = sentAt;
    }
}
