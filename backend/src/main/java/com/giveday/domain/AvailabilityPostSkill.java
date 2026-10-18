package com.giveday.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

@Entity
@Table(name = "availability_post_skill",
        uniqueConstraints = @UniqueConstraint(name = "ux_availability_post_skill",
                columnNames = {"availability_post_id", "skill"}))
public class AvailabilityPostSkill extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "availability_post_id", nullable = false)
    private AvailabilityPost availabilityPost;

    @Column(name = "skill", nullable = false, length = 120)
    private String skill;

    public AvailabilityPost getAvailabilityPost() {
        return availabilityPost;
    }

    public void setAvailabilityPost(AvailabilityPost availabilityPost) {
        this.availabilityPost = availabilityPost;
    }

    public String getSkill() {
        return skill;
    }

    public void setSkill(String skill) {
        this.skill = skill;
    }
}
