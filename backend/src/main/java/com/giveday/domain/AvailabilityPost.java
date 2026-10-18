package com.giveday.domain;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.HashSet;
import java.util.Set;

/** A volunteer (or team) advertising their availability, the reverse of an {@link Opportunity}. */
@Entity
@Table(name = "availability_post")
public class AvailabilityPost extends AuditableEntity {

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "creator_user_id", nullable = false)
    private AppUser creator;

    @Enumerated(EnumType.STRING)
    @Column(name = "post_type", nullable = false, length = 32)
    private AvailabilityPostType postType = AvailabilityPostType.INDIVIDUAL;

    @Column(name = "company_name", length = 200)
    private String companyName;

    @Column(name = "team_name", length = 200)
    private String teamName;

    @Column(name = "volunteer_count", nullable = false)
    private int volunteerCount = 1;

    @Column(name = "location_label", nullable = false, length = 120)
    private String locationLabel;

    @Column(name = "postcode_area", length = 12)
    private String postcodeArea;

    @Column(name = "latitude", precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(name = "longitude", precision = 9, scale = 6)
    private BigDecimal longitude;

    @Column(name = "travel_radius_km", nullable = false)
    private int travelRadiusKm = 25;

    @Column(name = "available_from", nullable = false)
    private LocalDate availableFrom;

    @Column(name = "available_to", nullable = false)
    private LocalDate availableTo;

    @Column(name = "earliest_start_time")
    private LocalTime earliestStartTime;

    @Column(name = "latest_finish_time")
    private LocalTime latestFinishTime;

    @Column(name = "transport_notes", length = 1000)
    private String transportNotes;

    @Enumerated(EnumType.STRING)
    @Column(name = "budget_preference", nullable = false, length = 32)
    private BudgetPreference budgetPreference = BudgetPreference.ANY;

    @Enumerated(EnumType.STRING)
    @Column(name = "environment_preference", nullable = false, length = 32)
    private EnvironmentPreference environmentPreference = EnvironmentPreference.ANY;

    @Enumerated(EnumType.STRING)
    @Column(name = "physical_preference", nullable = false, length = 32)
    private PhysicalPreference physicalPreference = PhysicalPreference.ANY;

    @Column(name = "introduction", length = 2000)
    private String introduction;

    @Enumerated(EnumType.STRING)
    @Column(name = "contact_preference", nullable = false, length = 32)
    private ContactPreference contactPreference = ContactPreference.PLATFORM;

    @Column(name = "expires_at", nullable = false)
    private LocalDate expiresAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 32)
    private AvailabilityPostStatus status = AvailabilityPostStatus.DRAFT;

    @Column(name = "moderation_reason", length = 2000)
    private String moderationReason;

    @Column(name = "submitted_at")
    private Instant submittedAt;

    @Column(name = "approved_at")
    private Instant approvedAt;

    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "availability_post_weekday", joinColumns = @JoinColumn(name = "availability_post_id"))
    @Column(name = "weekday")
    private Set<Integer> weekdays = new HashSet<>();

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "availability_post_activity_type",
            joinColumns = @JoinColumn(name = "availability_post_id"),
            inverseJoinColumns = @JoinColumn(name = "activity_type_id"))
    private Set<ActivityType> activityTypes = new HashSet<>();

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "availability_post_cause_type",
            joinColumns = @JoinColumn(name = "availability_post_id"),
            inverseJoinColumns = @JoinColumn(name = "cause_type_id"))
    private Set<CauseType> causeTypes = new HashSet<>();

    public AppUser getCreator() {
        return creator;
    }

    public void setCreator(AppUser creator) {
        this.creator = creator;
    }

    public AvailabilityPostType getPostType() {
        return postType;
    }

    public void setPostType(AvailabilityPostType postType) {
        this.postType = postType;
    }

    public String getCompanyName() {
        return companyName;
    }

    public void setCompanyName(String companyName) {
        this.companyName = companyName;
    }

    public String getTeamName() {
        return teamName;
    }

    public void setTeamName(String teamName) {
        this.teamName = teamName;
    }

    public int getVolunteerCount() {
        return volunteerCount;
    }

    public void setVolunteerCount(int volunteerCount) {
        this.volunteerCount = volunteerCount;
    }

    public String getLocationLabel() {
        return locationLabel;
    }

    public void setLocationLabel(String locationLabel) {
        this.locationLabel = locationLabel;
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

    public LocalDate getAvailableFrom() {
        return availableFrom;
    }

    public void setAvailableFrom(LocalDate availableFrom) {
        this.availableFrom = availableFrom;
    }

    public LocalDate getAvailableTo() {
        return availableTo;
    }

    public void setAvailableTo(LocalDate availableTo) {
        this.availableTo = availableTo;
    }

    public LocalTime getEarliestStartTime() {
        return earliestStartTime;
    }

    public void setEarliestStartTime(LocalTime earliestStartTime) {
        this.earliestStartTime = earliestStartTime;
    }

    public LocalTime getLatestFinishTime() {
        return latestFinishTime;
    }

    public void setLatestFinishTime(LocalTime latestFinishTime) {
        this.latestFinishTime = latestFinishTime;
    }

    public String getTransportNotes() {
        return transportNotes;
    }

    public void setTransportNotes(String transportNotes) {
        this.transportNotes = transportNotes;
    }

    public BudgetPreference getBudgetPreference() {
        return budgetPreference;
    }

    public void setBudgetPreference(BudgetPreference budgetPreference) {
        this.budgetPreference = budgetPreference;
    }

    public EnvironmentPreference getEnvironmentPreference() {
        return environmentPreference;
    }

    public void setEnvironmentPreference(EnvironmentPreference environmentPreference) {
        this.environmentPreference = environmentPreference;
    }

    public PhysicalPreference getPhysicalPreference() {
        return physicalPreference;
    }

    public void setPhysicalPreference(PhysicalPreference physicalPreference) {
        this.physicalPreference = physicalPreference;
    }

    public String getIntroduction() {
        return introduction;
    }

    public void setIntroduction(String introduction) {
        this.introduction = introduction;
    }

    public ContactPreference getContactPreference() {
        return contactPreference;
    }

    public void setContactPreference(ContactPreference contactPreference) {
        this.contactPreference = contactPreference;
    }

    public LocalDate getExpiresAt() {
        return expiresAt;
    }

    public void setExpiresAt(LocalDate expiresAt) {
        this.expiresAt = expiresAt;
    }

    public AvailabilityPostStatus getStatus() {
        return status;
    }

    public void setStatus(AvailabilityPostStatus status) {
        this.status = status;
    }

    public String getModerationReason() {
        return moderationReason;
    }

    public void setModerationReason(String moderationReason) {
        this.moderationReason = moderationReason;
    }

    public Instant getSubmittedAt() {
        return submittedAt;
    }

    public void setSubmittedAt(Instant submittedAt) {
        this.submittedAt = submittedAt;
    }

    public Instant getApprovedAt() {
        return approvedAt;
    }

    public void setApprovedAt(Instant approvedAt) {
        this.approvedAt = approvedAt;
    }

    /** ISO day-of-week, 1 = Monday .. 7 = Sunday. */
    public Set<Integer> getWeekdays() {
        return weekdays;
    }

    public void setWeekdays(Set<Integer> weekdays) {
        this.weekdays = weekdays;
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
}
