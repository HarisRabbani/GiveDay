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
import java.util.HashSet;
import java.util.Set;

@Entity
@Table(name = "opportunity")
public class Opportunity extends AuditableEntity {

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "organisation_id", nullable = false)
    private Organisation organisation;

    @Column(name = "title", nullable = false, length = 200)
    private String title;

    @Column(name = "summary", nullable = false, length = 500)
    private String summary;

    @Column(name = "description", nullable = false, columnDefinition = "text")
    private String description;

    @Column(name = "what_you_will_do", columnDefinition = "text")
    private String whatYouWillDo;

    @Column(name = "impact_description", columnDefinition = "text")
    private String impactDescription;

    @Column(name = "corporate_friendly", nullable = false)
    private boolean corporateFriendly = false;

    @Enumerated(EnumType.STRING)
    @Column(name = "schedule_type", nullable = false, length = 32)
    private ScheduleType scheduleType = ScheduleType.ONE_OFF;

    @Enumerated(EnumType.STRING)
    @Column(name = "environment", nullable = false, length = 32)
    private EnvironmentType environment = EnvironmentType.OUTDOOR;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "physical_level_code", referencedColumnName = "code", nullable = false)
    private PhysicalLevel physicalLevel;

    @Column(name = "minimum_age", nullable = false)
    private int minimumAge = 18;

    @Column(name = "under18_with_adult", nullable = false)
    private boolean under18WithAdult = false;

    @Column(name = "dbs_required", nullable = false)
    private boolean dbsRequired = false;

    @Column(name = "training_required", nullable = false)
    private boolean trainingRequired = false;

    @Column(name = "training_details", length = 1000)
    private String trainingDetails;

    @Column(name = "equipment_provided", length = 1000)
    private String equipmentProvided;

    @Column(name = "what_to_bring", length = 1000)
    private String whatToBring;

    @Column(name = "what_we_provide", length = 1000)
    private String whatWeProvide;

    @Column(name = "refreshments_info", length = 1000)
    private String refreshmentsInfo;

    @Column(name = "toilets_info", length = 500)
    private String toiletsInfo;

    @Column(name = "accessibility_info", length = 1000)
    private String accessibilityInfo;

    @Column(name = "wheelchair_accessible", nullable = false)
    private boolean wheelchairAccessible = false;

    @Column(name = "parking_info", length = 500)
    private String parkingInfo;

    @Column(name = "parking_available", nullable = false)
    private boolean parkingAvailable = false;

    @Column(name = "public_transport_info", length = 500)
    private String publicTransportInfo;

    @Column(name = "public_transport_nearby", nullable = false)
    private boolean publicTransportNearby = false;

    @Column(name = "weather_dependent", nullable = false)
    private boolean weatherDependent = false;

    @Column(name = "expenses_info", length = 1000)
    private String expensesInfo;

    @Column(name = "expenses_covered", nullable = false)
    private boolean expensesCovered = false;

    @Enumerated(EnumType.STRING)
    @Column(name = "cost_type", nullable = false, length = 32)
    private CostType costType = CostType.FREE;

    @Column(name = "cost_amount", precision = 10, scale = 2)
    private BigDecimal costAmount;

    @Column(name = "cost_description", length = 500)
    private String costDescription;

    @Column(name = "min_group_size", nullable = false)
    private int minGroupSize = 1;

    @Column(name = "max_group_size", nullable = false)
    private int maxGroupSize = 10;

    @Column(name = "min_notice_days", nullable = false)
    private int minNoticeDays = 1;

    @Column(name = "contact_via_platform", nullable = false)
    private boolean contactViaPlatform = true;

    @Column(name = "venue_name", length = 200)
    private String venueName;

    @Column(name = "address_line1", length = 200)
    private String addressLine1;

    @Column(name = "address_line2", length = 200)
    private String addressLine2;

    @Column(name = "city", length = 120)
    private String city;

    @Column(name = "postcode", length = 16)
    private String postcode;

    @Column(name = "latitude", precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(name = "longitude", precision = 9, scale = 6)
    private BigDecimal longitude;

    @Column(name = "remote", nullable = false)
    private boolean remote = false;

    @Enumerated(EnumType.STRING)
    @Column(name = "moderation_status", nullable = false, length = 32)
    private ModerationStatus moderationStatus = ModerationStatus.DRAFT;

    @Column(name = "moderation_reason", length = 2000)
    private String moderationReason;

    @Column(name = "last_availability_confirmed_at")
    private Instant lastAvailabilityConfirmedAt;

    @Column(name = "submitted_at")
    private Instant submittedAt;

    @Column(name = "published_at")
    private Instant publishedAt;

    @Column(name = "archived_at")
    private Instant archivedAt;

    @Column(name = "rating_average", precision = 3, scale = 2)
    private BigDecimal ratingAverage;

    @Column(name = "rating_count", nullable = false)
    private int ratingCount = 0;

    /** Maintained by the application: concatenated free-text used by the GIN search index. */
    @Column(name = "search_text", columnDefinition = "text")
    private String searchText;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private AppUser createdBy;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "opportunity_activity_type",
            joinColumns = @JoinColumn(name = "opportunity_id"),
            inverseJoinColumns = @JoinColumn(name = "activity_type_id"))
    private Set<ActivityType> activityTypes = new HashSet<>();

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "opportunity_cause_type",
            joinColumns = @JoinColumn(name = "opportunity_id"),
            inverseJoinColumns = @JoinColumn(name = "cause_type_id"))
    private Set<CauseType> causeTypes = new HashSet<>();

    public Organisation getOrganisation() {
        return organisation;
    }

    public void setOrganisation(Organisation organisation) {
        this.organisation = organisation;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getSummary() {
        return summary;
    }

    public void setSummary(String summary) {
        this.summary = summary;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public String getWhatYouWillDo() {
        return whatYouWillDo;
    }

    public void setWhatYouWillDo(String whatYouWillDo) {
        this.whatYouWillDo = whatYouWillDo;
    }

    public String getImpactDescription() {
        return impactDescription;
    }

    public void setImpactDescription(String impactDescription) {
        this.impactDescription = impactDescription;
    }

    public boolean isCorporateFriendly() {
        return corporateFriendly;
    }

    public void setCorporateFriendly(boolean corporateFriendly) {
        this.corporateFriendly = corporateFriendly;
    }

    public ScheduleType getScheduleType() {
        return scheduleType;
    }

    public void setScheduleType(ScheduleType scheduleType) {
        this.scheduleType = scheduleType;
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

    public int getMinimumAge() {
        return minimumAge;
    }

    public void setMinimumAge(int minimumAge) {
        this.minimumAge = minimumAge;
    }

    public boolean isUnder18WithAdult() {
        return under18WithAdult;
    }

    public void setUnder18WithAdult(boolean under18WithAdult) {
        this.under18WithAdult = under18WithAdult;
    }

    public boolean isDbsRequired() {
        return dbsRequired;
    }

    public void setDbsRequired(boolean dbsRequired) {
        this.dbsRequired = dbsRequired;
    }

    public boolean isTrainingRequired() {
        return trainingRequired;
    }

    public void setTrainingRequired(boolean trainingRequired) {
        this.trainingRequired = trainingRequired;
    }

    public String getTrainingDetails() {
        return trainingDetails;
    }

    public void setTrainingDetails(String trainingDetails) {
        this.trainingDetails = trainingDetails;
    }

    public String getEquipmentProvided() {
        return equipmentProvided;
    }

    public void setEquipmentProvided(String equipmentProvided) {
        this.equipmentProvided = equipmentProvided;
    }

    public String getWhatToBring() {
        return whatToBring;
    }

    public void setWhatToBring(String whatToBring) {
        this.whatToBring = whatToBring;
    }

    public String getWhatWeProvide() {
        return whatWeProvide;
    }

    public void setWhatWeProvide(String whatWeProvide) {
        this.whatWeProvide = whatWeProvide;
    }

    public String getRefreshmentsInfo() {
        return refreshmentsInfo;
    }

    public void setRefreshmentsInfo(String refreshmentsInfo) {
        this.refreshmentsInfo = refreshmentsInfo;
    }

    public String getToiletsInfo() {
        return toiletsInfo;
    }

    public void setToiletsInfo(String toiletsInfo) {
        this.toiletsInfo = toiletsInfo;
    }

    public String getAccessibilityInfo() {
        return accessibilityInfo;
    }

    public void setAccessibilityInfo(String accessibilityInfo) {
        this.accessibilityInfo = accessibilityInfo;
    }

    public boolean isWheelchairAccessible() {
        return wheelchairAccessible;
    }

    public void setWheelchairAccessible(boolean wheelchairAccessible) {
        this.wheelchairAccessible = wheelchairAccessible;
    }

    public String getParkingInfo() {
        return parkingInfo;
    }

    public void setParkingInfo(String parkingInfo) {
        this.parkingInfo = parkingInfo;
    }

    public boolean isParkingAvailable() {
        return parkingAvailable;
    }

    public void setParkingAvailable(boolean parkingAvailable) {
        this.parkingAvailable = parkingAvailable;
    }

    public String getPublicTransportInfo() {
        return publicTransportInfo;
    }

    public void setPublicTransportInfo(String publicTransportInfo) {
        this.publicTransportInfo = publicTransportInfo;
    }

    public boolean isPublicTransportNearby() {
        return publicTransportNearby;
    }

    public void setPublicTransportNearby(boolean publicTransportNearby) {
        this.publicTransportNearby = publicTransportNearby;
    }

    public boolean isWeatherDependent() {
        return weatherDependent;
    }

    public void setWeatherDependent(boolean weatherDependent) {
        this.weatherDependent = weatherDependent;
    }

    public String getExpensesInfo() {
        return expensesInfo;
    }

    public void setExpensesInfo(String expensesInfo) {
        this.expensesInfo = expensesInfo;
    }

    public boolean isExpensesCovered() {
        return expensesCovered;
    }

    public void setExpensesCovered(boolean expensesCovered) {
        this.expensesCovered = expensesCovered;
    }

    public CostType getCostType() {
        return costType;
    }

    public void setCostType(CostType costType) {
        this.costType = costType;
    }

    public BigDecimal getCostAmount() {
        return costAmount;
    }

    public void setCostAmount(BigDecimal costAmount) {
        this.costAmount = costAmount;
    }

    public String getCostDescription() {
        return costDescription;
    }

    public void setCostDescription(String costDescription) {
        this.costDescription = costDescription;
    }

    public int getMinGroupSize() {
        return minGroupSize;
    }

    public void setMinGroupSize(int minGroupSize) {
        this.minGroupSize = minGroupSize;
    }

    public int getMaxGroupSize() {
        return maxGroupSize;
    }

    public void setMaxGroupSize(int maxGroupSize) {
        this.maxGroupSize = maxGroupSize;
    }

    public int getMinNoticeDays() {
        return minNoticeDays;
    }

    public void setMinNoticeDays(int minNoticeDays) {
        this.minNoticeDays = minNoticeDays;
    }

    public boolean isContactViaPlatform() {
        return contactViaPlatform;
    }

    public void setContactViaPlatform(boolean contactViaPlatform) {
        this.contactViaPlatform = contactViaPlatform;
    }

    public String getVenueName() {
        return venueName;
    }

    public void setVenueName(String venueName) {
        this.venueName = venueName;
    }

    public String getAddressLine1() {
        return addressLine1;
    }

    public void setAddressLine1(String addressLine1) {
        this.addressLine1 = addressLine1;
    }

    public String getAddressLine2() {
        return addressLine2;
    }

    public void setAddressLine2(String addressLine2) {
        this.addressLine2 = addressLine2;
    }

    public String getCity() {
        return city;
    }

    public void setCity(String city) {
        this.city = city;
    }

    public String getPostcode() {
        return postcode;
    }

    public void setPostcode(String postcode) {
        this.postcode = postcode;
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

    public boolean isRemote() {
        return remote;
    }

    public void setRemote(boolean remote) {
        this.remote = remote;
    }

    public ModerationStatus getModerationStatus() {
        return moderationStatus;
    }

    public void setModerationStatus(ModerationStatus moderationStatus) {
        this.moderationStatus = moderationStatus;
    }

    public String getModerationReason() {
        return moderationReason;
    }

    public void setModerationReason(String moderationReason) {
        this.moderationReason = moderationReason;
    }

    public Instant getLastAvailabilityConfirmedAt() {
        return lastAvailabilityConfirmedAt;
    }

    public void setLastAvailabilityConfirmedAt(Instant lastAvailabilityConfirmedAt) {
        this.lastAvailabilityConfirmedAt = lastAvailabilityConfirmedAt;
    }

    public Instant getSubmittedAt() {
        return submittedAt;
    }

    public void setSubmittedAt(Instant submittedAt) {
        this.submittedAt = submittedAt;
    }

    public Instant getPublishedAt() {
        return publishedAt;
    }

    public void setPublishedAt(Instant publishedAt) {
        this.publishedAt = publishedAt;
    }

    public Instant getArchivedAt() {
        return archivedAt;
    }

    public void setArchivedAt(Instant archivedAt) {
        this.archivedAt = archivedAt;
    }

    public BigDecimal getRatingAverage() {
        return ratingAverage;
    }

    public void setRatingAverage(BigDecimal ratingAverage) {
        this.ratingAverage = ratingAverage;
    }

    public int getRatingCount() {
        return ratingCount;
    }

    public void setRatingCount(int ratingCount) {
        this.ratingCount = ratingCount;
    }

    public String getSearchText() {
        return searchText;
    }

    public void setSearchText(String searchText) {
        this.searchText = searchText;
    }

    public AppUser getCreatedBy() {
        return createdBy;
    }

    public void setCreatedBy(AppUser createdBy) {
        this.createdBy = createdBy;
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
