package com.giveday.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.MapsId;
import jakarta.persistence.OneToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.HashSet;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * One-to-one extension of {@link AppUser} holding volunteer-specific preferences.
 * Uses {@code @MapsId} because {@code user_id} is both primary key and foreign key.
 */
@Entity
@Table(name = "volunteer_profile")
public class VolunteerProfile {

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @OneToOne(fetch = FetchType.LAZY)
    @MapsId
    @JoinColumn(name = "user_id")
    private AppUser user;

    @Column(name = "home_town", length = 120)
    private String homeTown;

    @Column(name = "postcode_area", length = 12)
    private String postcodeArea;

    @Column(name = "latitude", precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(name = "longitude", precision = 9, scale = 6)
    private BigDecimal longitude;

    @Column(name = "travel_radius_km", nullable = false)
    private int travelRadiusKm = 25;

    @Column(name = "bio", length = 2000)
    private String bio;

    @Column(name = "skills", length = 1000)
    private String skills;

    @Column(name = "accessibility_notes", length = 1000)
    private String accessibilityNotes;

    @Column(name = "discoverable", nullable = false)
    private boolean discoverable = false;

    @Column(name = "share_contact_with_verified", nullable = false)
    private boolean shareContactWithVerified = false;

    @Column(name = "participate_in_reputation", nullable = false)
    private boolean participateInReputation = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    @Column(name = "version", nullable = false)
    private long version;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "volunteer_profile_activity_type",
            joinColumns = @JoinColumn(name = "user_id"),
            inverseJoinColumns = @JoinColumn(name = "activity_type_id"))
    private Set<ActivityType> activityTypes = new HashSet<>();

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "volunteer_profile_cause_type",
            joinColumns = @JoinColumn(name = "user_id"),
            inverseJoinColumns = @JoinColumn(name = "cause_type_id"))
    private Set<CauseType> causeTypes = new HashSet<>();

    @PrePersist
    protected void stampCreated() {
        Instant now = Instant.now();
        if (createdAt == null) {
            createdAt = now;
        }
        updatedAt = now;
    }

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

    public String getHomeTown() {
        return homeTown;
    }

    public void setHomeTown(String homeTown) {
        this.homeTown = homeTown;
    }

    public String getPostcodeArea() {
        return postcodeArea;
    }

    public void setPostcodeArea(String postcodeArea) {
        this.postcodeArea = postcodeArea;
    }

    public BigDecimal getLatitude() {
        return latitude;
    }

    public void setLatitude(BigDecimal latitude) {
        this.latitude = latitude;
    }

    public BigDecimal getLongitude() {
        return longitude;
    }

    public void setLongitude(BigDecimal longitude) {
        this.longitude = longitude;
    }

    public int getTravelRadiusKm() {
        return travelRadiusKm;
    }

    public void setTravelRadiusKm(int travelRadiusKm) {
        this.travelRadiusKm = travelRadiusKm;
    }

    public String getBio() {
        return bio;
    }

    public void setBio(String bio) {
        this.bio = bio;
    }

    public String getSkills() {
        return skills;
    }

    public void setSkills(String skills) {
        this.skills = skills;
    }

    public String getAccessibilityNotes() {
        return accessibilityNotes;
    }

    public void setAccessibilityNotes(String accessibilityNotes) {
        this.accessibilityNotes = accessibilityNotes;
    }

    public boolean isDiscoverable() {
        return discoverable;
    }

    public void setDiscoverable(boolean discoverable) {
        this.discoverable = discoverable;
    }

    public boolean isShareContactWithVerified() {
        return shareContactWithVerified;
    }

    public void setShareContactWithVerified(boolean shareContactWithVerified) {
        this.shareContactWithVerified = shareContactWithVerified;
    }

    public boolean isParticipateInReputation() {
        return participateInReputation;
    }

    public void setParticipateInReputation(boolean participateInReputation) {
        this.participateInReputation = participateInReputation;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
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

    public Set<ActivityType> getActivityTypes() {
        return activityTypes;
    }

    public void setActivityTypes(Set<ActivityType> activityTypes) {
        this.activityTypes = activityTypes;
    }

    public Set<CauseType> getCauseTypes() {
        return causeTypes;
    }

    public void setCauseTypes(Set<CauseType> causeTypes) {
        this.causeTypes = causeTypes;
    }

    @Override
    public boolean equals(Object other) {
        if (this == other) {
            return true;
        }
        if (!(other instanceof VolunteerProfile that)) {
            return false;
        }
        return userId != null && Objects.equals(userId, that.userId);
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
