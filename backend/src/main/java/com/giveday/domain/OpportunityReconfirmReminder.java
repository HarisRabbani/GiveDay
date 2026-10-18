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

/** Records that a reconfirmation reminder cycle has already been sent for an opportunity. */
@Entity
@Table(name = "opportunity_reconfirm_reminder",
        uniqueConstraints = @UniqueConstraint(name = "ux_opportunity_reconfirm_reminder",
                columnNames = {"opportunity_id", "reminder_cycle"}))
public class OpportunityReconfirmReminder extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "opportunity_id", nullable = false)
    private Opportunity opportunity;

    @Column(name = "reminder_cycle", nullable = false, length = 64)
    private String reminderCycle;

    @Column(name = "sent_at", nullable = false)
    private Instant sentAt;

    @PrePersist
    protected void stampSent() {
        if (sentAt == null) {
            sentAt = Instant.now();
        }
    }

    public Opportunity getOpportunity() {
        return opportunity;
    }

    public void setOpportunity(Opportunity opportunity) {
        this.opportunity = opportunity;
    }

    public String getReminderCycle() {
        return reminderCycle;
    }

    public void setReminderCycle(String reminderCycle) {
        this.reminderCycle = reminderCycle;
    }

    public Instant getSentAt() {
        return sentAt;
    }

    public void setSentAt(Instant sentAt) {
        this.sentAt = sentAt;
    }
}
