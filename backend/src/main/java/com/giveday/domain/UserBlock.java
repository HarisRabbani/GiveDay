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

@Entity
@Table(name = "user_block",
        uniqueConstraints = @UniqueConstraint(name = "ux_user_block", columnNames = {"blocker_user_id", "blocked_user_id"}))
public class UserBlock extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "blocker_user_id", nullable = false)
    private AppUser blocker;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "blocked_user_id", nullable = false)
    private AppUser blocked;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void stampCreated() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
    }

    public AppUser getBlocker() {
        return blocker;
    }

    public void setBlocker(AppUser blocker) {
        this.blocker = blocker;
    }

    public AppUser getBlocked() {
        return blocked;
    }

    public void setBlocked(AppUser blocked) {
        this.blocked = blocked;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}
