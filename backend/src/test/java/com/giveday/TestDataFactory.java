package com.giveday;

import com.giveday.domain.AccountStatus;
import com.giveday.domain.ActivityType;
import com.giveday.domain.AppUser;
import com.giveday.domain.AvailabilityPost;
import com.giveday.domain.AvailabilityPostType;
import com.giveday.domain.AvailabilityPostStatus;
import com.giveday.domain.BudgetPreference;
import com.giveday.domain.EnvironmentPreference;
import com.giveday.domain.PhysicalPreference;
import com.giveday.domain.ContactPreference;
import com.giveday.domain.Booking;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.CauseType;
import com.giveday.domain.CostType;
import com.giveday.domain.EnvironmentType;
import com.giveday.domain.MembershipStatus;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationMember;
import com.giveday.domain.OrganisationRole;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.OrganisationType;
import com.giveday.domain.PhysicalLevel;
import com.giveday.domain.PlatformRole;
import com.giveday.domain.ScheduleType;
import com.giveday.domain.SlotStatus;
import com.giveday.domain.UserNotificationPreference;
import com.giveday.domain.VolunteerProfile;
import com.giveday.repository.ActivityTypeRepository;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.CauseTypeRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.repository.PhysicalLevelRepository;
import com.giveday.repository.UserNotificationPreferenceRepository;
import com.giveday.repository.VolunteerProfileRepository;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Builds realistic fixtures for integration tests.
 *
 * <p>Creating an opportunity that is genuinely searchable takes a verified organisation, an
 * approved listing, reference data and at least one open future slot. Doing that inline in
 * every test would bury what each test is actually asserting.
 */
@TestComponent
public class TestDataFactory {

    public static final String PASSWORD = "CorrectHorse123!";

    private final AppUserRepository userRepository;
    private final VolunteerProfileRepository profileRepository;
    private final UserNotificationPreferenceRepository preferenceRepository;
    private final OrganisationRepository organisationRepository;
    private final OrganisationMemberRepository memberRepository;
    private final OpportunityRepository opportunityRepository;
    private final OpportunitySlotRepository slotRepository;
    private final com.giveday.repository.AvailabilityPostRepository availabilityPostRepository;
    private final BookingRepository bookingRepository;
    private final ActivityTypeRepository activityTypeRepository;
    private final CauseTypeRepository causeTypeRepository;
    private final PhysicalLevelRepository physicalLevelRepository;
    private final PasswordEncoder passwordEncoder;

    private final AtomicInteger counter = new AtomicInteger();

    public TestDataFactory(AppUserRepository userRepository,
                           VolunteerProfileRepository profileRepository,
                           UserNotificationPreferenceRepository preferenceRepository,
                           OrganisationRepository organisationRepository,
                           OrganisationMemberRepository memberRepository,
                           OpportunityRepository opportunityRepository,
                           OpportunitySlotRepository slotRepository,
                           com.giveday.repository.AvailabilityPostRepository availabilityPostRepository,
                           BookingRepository bookingRepository,
                           ActivityTypeRepository activityTypeRepository,
                           CauseTypeRepository causeTypeRepository,
                           PhysicalLevelRepository physicalLevelRepository,
                           PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.profileRepository = profileRepository;
        this.preferenceRepository = preferenceRepository;
        this.organisationRepository = organisationRepository;
        this.memberRepository = memberRepository;
        this.opportunityRepository = opportunityRepository;
        this.slotRepository = slotRepository;
        this.availabilityPostRepository = availabilityPostRepository;
        this.bookingRepository = bookingRepository;
        this.activityTypeRepository = activityTypeRepository;
        this.causeTypeRepository = causeTypeRepository;
        this.physicalLevelRepository = physicalLevelRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional
    public AppUser volunteer(String email) {
        AppUser user = new AppUser();
        user.setEmail(email);
        user.setDisplayName(email.split("@")[0]);
        user.setPasswordHash(passwordEncoder.encode(PASSWORD));
        user.setStatus(AccountStatus.ACTIVE);
        user.setEmailVerified(true);
        user.getPlatformRoles().add(PlatformRole.VOLUNTEER);
        userRepository.save(user);

        VolunteerProfile profile = new VolunteerProfile();
        profile.setUser(user);
        profileRepository.save(profile);

        UserNotificationPreference preference = new UserNotificationPreference();
        preference.setUser(user);
        preferenceRepository.save(preference);
        return user;
    }

    @Transactional
    public AppUser admin(String email) {
        AppUser user = volunteer(email);
        user.getPlatformRoles().add(PlatformRole.PLATFORM_ADMIN);
        return userRepository.save(user);
    }

    @Transactional
    public Organisation organisation(String name, OrganisationStatus status,
                                     double latitude, double longitude, String city) {
        Organisation organisation = new Organisation();
        organisation.setName(name);
        organisation.setSlug(slug(name));
        organisation.setDescription("Fixture organisation for tests.");
        organisation.setOrganisationType(OrganisationType.CHARITY);
        organisation.setStatus(status);
        organisation.setCity(city);
        organisation.setLatitude(BigDecimal.valueOf(latitude));
        organisation.setLongitude(BigDecimal.valueOf(longitude));
        organisation.setPublicEmail("hello@example.org");
        if (status == OrganisationStatus.VERIFIED) {
            organisation.setVerifiedAt(Instant.now());
        }
        return organisationRepository.save(organisation);
    }

    @Transactional
    public Organisation verifiedOrganisation(String name) {
        return organisation(name, OrganisationStatus.VERIFIED, 53.4808, -2.2426, "Manchester");
    }

    @Transactional
    public OrganisationMember member(Organisation organisation, AppUser user, OrganisationRole role) {
        AppUser managed = userRepository.findById(user.getId()).orElseThrow();
        managed.getPlatformRoles().add(PlatformRole.ORGANISATION);

        OrganisationMember member = new OrganisationMember();
        member.setOrganisation(organisation);
        member.setUser(managed);
        member.setOrgRole(role);
        member.setStatus(MembershipStatus.ACTIVE);
        return memberRepository.save(member);
    }

    /** A fully-formed, publicly searchable opportunity. */
    @Transactional
    public Opportunity opportunity(Organisation organisation, String title, OpportunityOptions options) {
        PhysicalLevel level = physicalLevelRepository.findById(options.physicalLevelCode()).orElseThrow();

        Opportunity opportunity = new Opportunity();
        opportunity.setOrganisation(organisation);
        opportunity.setTitle(title);
        opportunity.setSummary(options.summary() == null ? title + " summary" : options.summary());
        opportunity.setDescription(options.description() == null
                ? "A practical volunteering session." : options.description());
        opportunity.setScheduleType(ScheduleType.ONE_OFF);
        opportunity.setEnvironment(options.environment());
        opportunity.setPhysicalLevel(level);
        opportunity.setMinimumAge(options.minimumAge());
        opportunity.setCostType(options.costType());
        opportunity.setCostAmount(options.costAmount());
        opportunity.setMinGroupSize(options.minGroupSize());
        opportunity.setMaxGroupSize(options.maxGroupSize());
        opportunity.setMinNoticeDays(options.minNoticeDays());
        opportunity.setCorporateFriendly(options.corporateFriendly());
        opportunity.setWheelchairAccessible(options.wheelchairAccessible());
        opportunity.setDbsRequired(options.dbsRequired());
        opportunity.setRemote(options.environment() == EnvironmentType.REMOTE);
        opportunity.setCity(options.city());
        opportunity.setModerationStatus(options.moderationStatus());

        if (opportunity.isRemote()) {
            opportunity.setLatitude(null);
            opportunity.setLongitude(null);
        } else {
            opportunity.setLatitude(BigDecimal.valueOf(options.latitude()));
            opportunity.setLongitude(BigDecimal.valueOf(options.longitude()));
        }

        if (options.activityTypeCode() != null) {
            activityTypeRepository.findByActiveTrueOrderBySortOrderAsc().stream()
                    .filter(type -> type.getCode().equals(options.activityTypeCode()))
                    .findFirst()
                    .ifPresent(type -> opportunity.getActivityTypes().add(type));
        }
        if (options.causeTypeCode() != null) {
            causeTypeRepository.findByActiveTrueOrderBySortOrderAsc().stream()
                    .filter(type -> type.getCode().equals(options.causeTypeCode()))
                    .findFirst()
                    .ifPresent(type -> opportunity.getCauseTypes().add(type));
        }

        if (options.moderationStatus() == ModerationStatus.APPROVED) {
            opportunity.setPublishedAt(Instant.now());
            opportunity.setLastAvailabilityConfirmedAt(Instant.now());
        }

        // Mirrors what OpportunityService maintains, so full-text search works in tests.
        StringBuilder searchText = new StringBuilder()
                .append(title).append(' ')
                .append(opportunity.getSummary()).append(' ')
                .append(opportunity.getDescription()).append(' ')
                .append(organisation.getName()).append(' ');
        opportunity.getActivityTypes().forEach(type -> searchText.append(type.getLabel()).append(' '));
        opportunity.getCauseTypes().forEach(type -> searchText.append(type.getLabel()).append(' '));
        opportunity.setSearchText(searchText.toString().trim());

        return opportunityRepository.save(opportunity);
    }

    @Transactional
    public Opportunity approvedOpportunity(Organisation organisation, String title) {
        return opportunity(organisation, title, OpportunityOptions.defaults());
    }

    @Transactional
    public OpportunitySlot slot(Opportunity opportunity, LocalDate date,
                                LocalTime start, LocalTime end, int capacity) {
        OpportunitySlot slot = new OpportunitySlot();
        slot.setOpportunity(opportunity);
        slot.setSlotDate(date);
        slot.setStartTime(start);
        slot.setEndTime(end);
        slot.setCapacity(capacity);
        slot.setStatus(SlotStatus.OPEN);
        slot.setWaitlistEnabled(true);
        return slotRepository.save(slot);
    }

    /** An approved availability post, the thing an organisation's invitation answers. */
    @Transactional
    public AvailabilityPost approvedAvailabilityPost(AppUser creator) {
        AvailabilityPost post = new AvailabilityPost();
        post.setCreator(userRepository.findById(creator.getId()).orElseThrow());
        post.setPostType(AvailabilityPostType.INDIVIDUAL);
        post.setVolunteerCount(1);
        post.setLocationLabel("Manchester");
        post.setPostcodeArea("M1");
        post.setLatitude(BigDecimal.valueOf(53.4808));
        post.setLongitude(BigDecimal.valueOf(-2.2426));
        post.setTravelRadiusKm(30);
        post.setAvailableFrom(LocalDate.now().plusDays(7));
        post.setAvailableTo(LocalDate.now().plusDays(60));
        post.setEarliestStartTime(LocalTime.of(9, 0));
        post.setLatestFinishTime(LocalTime.of(17, 0));
        post.setBudgetPreference(BudgetPreference.FREE_ONLY);
        post.setEnvironmentPreference(EnvironmentPreference.ANY);
        post.setPhysicalPreference(PhysicalPreference.ANY);
        post.setContactPreference(ContactPreference.PLATFORM);
        post.setIntroduction("Happy to help where I am needed.");
        post.setExpiresAt(LocalDate.now().plusDays(90));
        post.setStatus(AvailabilityPostStatus.APPROVED);
        post.getWeekdays().addAll(List.of(1, 2, 3, 4, 5));
        return availabilityPostRepository.save(post);
    }

    @Transactional
    public Booking booking(Opportunity opportunity, OpportunitySlot slot, AppUser organiser,
                           int partySize, BookingStatus status) {
        Booking booking = new Booking();
        booking.setReference("GD-TEST" + counter.incrementAndGet());
        booking.setOpportunity(opportunity);
        booking.setSlot(slot);
        booking.setOrganiser(organiser);
        booking.setPartySize(partySize);
        booking.setStatus(status);
        if (status == BookingStatus.ACCEPTED) {
            booking.setAcceptedAt(Instant.now());
        }
        return bookingRepository.save(booking);
    }

    private String slug(String name) {
        return name.toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-|-$", "") + "-" + counter.incrementAndGet();
    }

    /** Tunable attributes of a fixture opportunity; sensible defaults for everything. */
    public record OpportunityOptions(
            String summary,
            String description,
            ModerationStatus moderationStatus,
            EnvironmentType environment,
            String physicalLevelCode,
            CostType costType,
            BigDecimal costAmount,
            int minGroupSize,
            int maxGroupSize,
            int minNoticeDays,
            int minimumAge,
            boolean corporateFriendly,
            boolean wheelchairAccessible,
            boolean dbsRequired,
            double latitude,
            double longitude,
            String city,
            String activityTypeCode,
            String causeTypeCode) {

        public static OpportunityOptions defaults() {
            return new OpportunityOptions(null, null, ModerationStatus.APPROVED,
                    EnvironmentType.OUTDOOR, "MODERATE", CostType.FREE, null,
                    1, 10, 0, 18, false, false, false,
                    53.4808, -2.2426, "Manchester", "GARDENING", "ENVIRONMENT");
        }

        /** Overrides the description, which is part of the indexed search text. */
        public OpportunityOptions withDescription(String description) {
            return new OpportunityOptions(summary, description, moderationStatus, environment,
                    physicalLevelCode, costType, costAmount, minGroupSize, maxGroupSize,
                    minNoticeDays, minimumAge, corporateFriendly, wheelchairAccessible, dbsRequired,
                    latitude, longitude, city, activityTypeCode, causeTypeCode);
        }

        public OpportunityOptions withStatus(ModerationStatus status) {
            return new OpportunityOptions(summary, description, status, environment, physicalLevelCode,
                    costType, costAmount, minGroupSize, maxGroupSize, minNoticeDays, minimumAge,
                    corporateFriendly, wheelchairAccessible, dbsRequired, latitude, longitude, city,
                    activityTypeCode, causeTypeCode);
        }

        public OpportunityOptions withGroupSize(int min, int max) {
            return new OpportunityOptions(summary, description, moderationStatus, environment,
                    physicalLevelCode, costType, costAmount, min, max, minNoticeDays, minimumAge,
                    corporateFriendly, wheelchairAccessible, dbsRequired, latitude, longitude, city,
                    activityTypeCode, causeTypeCode);
        }

        public OpportunityOptions withLocation(double lat, double lng, String town) {
            return new OpportunityOptions(summary, description, moderationStatus, environment,
                    physicalLevelCode, costType, costAmount, minGroupSize, maxGroupSize, minNoticeDays,
                    minimumAge, corporateFriendly, wheelchairAccessible, dbsRequired, lat, lng, town,
                    activityTypeCode, causeTypeCode);
        }

        public OpportunityOptions withCost(CostType type, BigDecimal amount) {
            return new OpportunityOptions(summary, description, moderationStatus, environment,
                    physicalLevelCode, type, amount, minGroupSize, maxGroupSize, minNoticeDays,
                    minimumAge, corporateFriendly, wheelchairAccessible, dbsRequired, latitude,
                    longitude, city, activityTypeCode, causeTypeCode);
        }

        public OpportunityOptions withEnvironment(EnvironmentType type) {
            return new OpportunityOptions(summary, description, moderationStatus, type,
                    physicalLevelCode, costType, costAmount, minGroupSize, maxGroupSize, minNoticeDays,
                    minimumAge, corporateFriendly, wheelchairAccessible, dbsRequired, latitude,
                    longitude, city, activityTypeCode, causeTypeCode);
        }

        public OpportunityOptions withActivity(String activityCode) {
            return new OpportunityOptions(summary, description, moderationStatus, environment,
                    physicalLevelCode, costType, costAmount, minGroupSize, maxGroupSize, minNoticeDays,
                    minimumAge, corporateFriendly, wheelchairAccessible, dbsRequired, latitude,
                    longitude, city, activityCode, causeTypeCode);
        }

        public OpportunityOptions withNoticeDays(int days) {
            return new OpportunityOptions(summary, description, moderationStatus, environment,
                    physicalLevelCode, costType, costAmount, minGroupSize, maxGroupSize, days,
                    minimumAge, corporateFriendly, wheelchairAccessible, dbsRequired, latitude,
                    longitude, city, activityTypeCode, causeTypeCode);
        }

        public OpportunityOptions corporate() {
            return new OpportunityOptions(summary, description, moderationStatus, environment,
                    physicalLevelCode, costType, costAmount, minGroupSize, maxGroupSize, minNoticeDays,
                    minimumAge, true, wheelchairAccessible, dbsRequired, latitude, longitude, city,
                    activityTypeCode, causeTypeCode);
        }

        public OpportunityOptions withTitleText(String summaryText) {
            return new OpportunityOptions(summaryText, description, moderationStatus, environment,
                    physicalLevelCode, costType, costAmount, minGroupSize, maxGroupSize, minNoticeDays,
                    minimumAge, corporateFriendly, wheelchairAccessible, dbsRequired, latitude,
                    longitude, city, activityTypeCode, causeTypeCode);
        }
    }

    /** Convenience for tests that need several activity codes. */
    public List<ActivityType> activityTypes() {
        return activityTypeRepository.findByActiveTrueOrderBySortOrderAsc();
    }

    public List<CauseType> causeTypes() {
        return causeTypeRepository.findByActiveTrueOrderBySortOrderAsc();
    }

    public Set<String> physicalLevelCodes() {
        return Set.of("LIGHT", "MODERATE", "DEMANDING");
    }
}
