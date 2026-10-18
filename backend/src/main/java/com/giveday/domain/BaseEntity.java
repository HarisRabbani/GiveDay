package com.giveday.domain;

import jakarta.persistence.Id;
import jakarta.persistence.MappedSuperclass;
import jakarta.persistence.PrePersist;

import java.util.Objects;
import java.util.UUID;

/**
 * Common base for every entity keyed by an application-assigned {@code uuid} primary key.
 * There is no database default for {@code id}, so it is generated here on first persist.
 */
@MappedSuperclass
public abstract class BaseEntity {

    @Id
    private UUID id;

    @PrePersist
    protected void assignIdIfMissing() {
        if (id == null) {
            id = UUID.randomUUID();
        }
    }

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    @Override
    public boolean equals(Object other) {
        if (this == other) {
            return true;
        }
        if (!(other instanceof BaseEntity that)) {
            return false;
        }
        return id != null && Objects.equals(id, that.id);
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
