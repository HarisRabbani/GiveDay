package com.giveday.domain;

import jakarta.persistence.Column;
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
import java.util.HashSet;
import java.util.Set;

@Entity
@Table(name = "saved_search")
public class SavedSearch extends AuditableEntity {

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private AppUser user;

    @Column(name = "name", nullable = false, length = 120)
    private String name;

    @Column(name = "text_query", length = 255)
    private String textQuery;

    @Column(name = "location_label", length = 120)
    private String locationLabel;

    @Column(name = "latitude", precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(name = "longitude", precision = 9, scale = 6)
    private BigDecimal longitude;

    @Column(name = "radius_km")
    private Integer radiusKm;

    @Column(name = "date_from")
    private LocalDate dateFrom;

    @Column(name = "date_to")
    private LocalDate dateTo;

    @Enumerated(EnumType.STRING)
    @Column(name = "time_of_day", length = 32)
    private TimeOfDay timeOfDay;

    @Column(name = "group_size")
    private Integer groupSize;

    @Enumerated(EnumType.STRING)
    @Column(name = "cost_filter", length = 32)
    private CostFilter costFilter;

    @Enumerated(EnumType.STRING)
    @Column(name = "environment", length = 32)
    private EnvironmentType environment;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "physical_level_code", referencedColumnName = "code")
    private PhysicalLevel physicalLevel;

    @Column(name = "corporate_friendly")
    private Boolean corporateFriendly;

    @Column(name = "wheelchair_accessible")
    private Boolean wheelchairAccessible;

    @Column(name = "dbs_required")
    private Boolean dbsRequired;

    @Column(name = "remote_only")
    private Boolean remoteOnly;

    @Column(name = "min_duration_minutes")
    private Integer minDurationMinutes;

    @Column(name = "max_duration_minutes")
    private Integer maxDurationMinutes;

    @Column(name = "alerts_enabled", nullable = false)
    private boolean alertsEnabled = false;

    @Column(name = "last_notified_at")
    private Instant lastNotifiedAt;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "saved_search_activity_type",
            joinColumns = @JoinColumn(name = "saved_search_id"),
            inverseJoinColumns = @JoinColumn(name = "activity_type_id"))
    private Set<ActivityType> activityTypes = new HashSet<>();

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "saved_search_cause_type",
            joinColumns = @JoinColumn(name = "saved_search_id"),
            inverseJoinColumns = @JoinColumn(name = "cause_type_id"))
    private Set<CauseType> causeTypes = new HashSet<>();

    public AppUser getUser() {
        return user;
    }

    public void setUser(AppUser user) {
        this.user = user;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getTextQuery() {
        return textQuery;
    }

    public void setTextQuery(String textQuery) {
        this.textQuery = textQuery;
    }

    public String getLocationLabel() {
        return locationLabel;
    }

    public void setLocationLabel(String locationLabel) {
        this.locationLabel = locationLabel;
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

    public Integer getRadiusKm() {
        return radiusKm;
    }

    public void setRadiusKm(Integer radiusKm) {
        this.radiusKm = radiusKm;
    }

    public LocalDate getDateFrom() {
        return dateFrom;
    }

    public void setDateFrom(LocalDate dateFrom) {
        this.dateFrom = dateFrom;
    }

    public LocalDate getDateTo() {
        return dateTo;
    }

    public void setDateTo(LocalDate dateTo) {
        this.dateTo = dateTo;
    }

    public TimeOfDay getTimeOfDay() {
        return timeOfDay;
    }

    public void setTimeOfDay(TimeOfDay timeOfDay) {
        this.timeOfDay = timeOfDay;
    }

    public Integer getGroupSize() {
        return groupSize;
    }

    public void setGroupSize(Integer groupSize) {
        this.groupSize = groupSize;
    }

    public CostFilter getCostFilter() {
        return costFilter;
    }

    public void setCostFilter(CostFilter costFilter) {
        this.costFilter = costFilter;
    }

    public EnvironmentType getEnvironment() {
        return environment;
    }

    public void setEnvironment(EnvironmentType environment) {
        this.environment = environment;
    }

    public PhysicalLevel getPhysicalLevel() {
        return physicalLevel;
    }

    public void setPhysicalLevel(PhysicalLevel physicalLevel) {
        this.physicalLevel = physicalLevel;
    }

    public Boolean getCorporateFriendly() {
        return corporateFriendly;
    }

    public void setCorporateFriendly(Boolean corporateFriendly) {
        this.corporateFriendly = corporateFriendly;
    }

    public Boolean getWheelchairAccessible() {
        return wheelchairAccessible;
    }

    public void setWheelchairAccessible(Boolean wheelchairAccessible) {
        this.wheelchairAccessible = wheelchairAccessible;
    }

    public Boolean getDbsRequired() {
        return dbsRequired;
    }

    public void setDbsRequired(Boolean dbsRequired) {
        this.dbsRequired = dbsRequired;
    }

    public Boolean getRemoteOnly() {
        return remoteOnly;
    }

    public void setRemoteOnly(Boolean remoteOnly) {
        this.remoteOnly = remoteOnly;
    }

    public Integer getMinDurationMinutes() {
        return minDurationMinutes;
    }

    public void setMinDurationMinutes(Integer minDurationMinutes) {
        this.minDurationMinutes = minDurationMinutes;
    }

    public Integer getMaxDurationMinutes() {
        return maxDurationMinutes;
    }

    public void setMaxDurationMinutes(Integer maxDurationMinutes) {
        this.maxDurationMinutes = maxDurationMinutes;
    }

    public boolean isAlertsEnabled() {
        return alertsEnabled;
    }

    public void setAlertsEnabled(boolean alertsEnabled) {
        this.alertsEnabled = alertsEnabled;
    }

    public Instant getLastNotifiedAt() {
        return lastNotifiedAt;
    }

    public void setLastNotifiedAt(Instant lastNotifiedAt) {
        this.lastNotifiedAt = lastNotifiedAt;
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
