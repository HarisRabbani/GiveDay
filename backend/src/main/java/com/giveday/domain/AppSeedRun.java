package com.giveday.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;

/**
 * Marks a demo seed run as finished. Written in the same transaction as the seed
 * data, so a partial failure leaves no success marker for {@code seed_id} to match.
 */
@Entity
@Table(name = "app_seed_run")
public class AppSeedRun extends BaseEntity {

    @Column(name = "seed_id", nullable = false, unique = true, length = 64)
    private String seedId;

    @Column(name = "seed_version", nullable = false, length = 32)
    private String seedVersion;

    @Column(name = "completed_at", nullable = false)
    private Instant completedAt;

    @PrePersist
    protected void stampCompleted() {
        if (completedAt == null) {
            completedAt = Instant.now();
        }
    }

    public String getSeedId() {
        return seedId;
    }

    public void setSeedId(String seedId) {
        this.seedId = seedId;
    }

    public String getSeedVersion() {
        return seedVersion;
    }

    public void setSeedVersion(String seedVersion) {
        this.seedVersion = seedVersion;
    }

    public Instant getCompletedAt() {
        return completedAt;
    }

    public void setCompletedAt(Instant completedAt) {
        this.completedAt = completedAt;
    }
}
