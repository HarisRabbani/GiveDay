package com.giveday.seed;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.AccountStatus;
import com.giveday.domain.ActivityType;
import com.giveday.domain.AppSeedRun;
import com.giveday.domain.AppUser;
import com.giveday.domain.AvailabilityPost;
import com.giveday.domain.AvailabilityPostStatus;
import com.giveday.domain.AvailabilityPostType;
import com.giveday.domain.Booking;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.BudgetPreference;
import com.giveday.domain.CauseType;
import com.giveday.domain.ContactPreference;
import com.giveday.domain.ContentReport;
import com.giveday.domain.Conversation;
import com.giveday.domain.ConversationParticipant;
import com.giveday.domain.CostType;
import com.giveday.domain.EnvironmentPreference;
import com.giveday.domain.EnvironmentType;
import com.giveday.domain.FavouriteOpportunity;
import com.giveday.domain.FavouriteOrganisation;
import com.giveday.domain.Invitation;
import com.giveday.domain.InvitationStatus;
import com.giveday.domain.MediaAsset;
import com.giveday.domain.MediaModerationStatus;
import com.giveday.domain.MembershipStatus;
import com.giveday.domain.Message;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.Notification;
import com.giveday.domain.ModerationAction;
import com.giveday.domain.ModerationActionType;
import com.giveday.repository.ModerationActionRepository;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunityImage;
import com.giveday.domain.OpportunitySkill;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationMember;
import com.giveday.domain.OrganisationRole;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.OrganisationType;
import com.giveday.domain.PhysicalLevel;
import com.giveday.domain.PhysicalPreference;
import com.giveday.domain.PlatformRole;
import com.giveday.domain.ReportEntityType;
import com.giveday.domain.ReportReason;
import com.giveday.domain.ReportStatus;
import com.giveday.domain.Review;
import com.giveday.domain.ReviewDirection;
import com.giveday.domain.ReviewStatus;
import com.giveday.domain.SavedSearch;
import com.giveday.domain.ScheduleType;
import com.giveday.domain.SlotStatus;
import com.giveday.domain.TimeOfDay;
import com.giveday.domain.UserNotificationPreference;
import com.giveday.domain.VolunteerProfile;
import com.giveday.domain.WaitlistEntry;
import com.giveday.domain.WaitlistStatus;
import com.giveday.repository.ActivityTypeRepository;
import com.giveday.repository.AppSeedRunRepository;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.AvailabilityPostRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.CauseTypeRepository;
import com.giveday.repository.ContentReportRepository;
import com.giveday.repository.ConversationParticipantRepository;
import com.giveday.repository.ConversationRepository;
import com.giveday.repository.FavouriteOpportunityRepository;
import com.giveday.repository.FavouriteOrganisationRepository;
import com.giveday.repository.InvitationRepository;
import com.giveday.repository.MediaAssetRepository;
import com.giveday.repository.MessageRepository;
import com.giveday.repository.NotificationRepository;
import com.giveday.repository.OpportunityImageRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySkillRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.repository.PhysicalLevelRepository;
import com.giveday.repository.ReportReasonRepository;
import com.giveday.repository.ReviewRepository;
import com.giveday.repository.SavedSearchRepository;
import com.giveday.repository.UserNotificationPreferenceRepository;
import com.giveday.repository.VolunteerProfileRepository;
import com.giveday.repository.WaitlistEntryRepository;
import com.giveday.storage.MediaStorage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

/**
 * Builds the demo dataset.
 *
 * <p>Everything runs in a single transaction, and the {@code app_seed_run} marker is
 * written inside it. A partial failure therefore rolls back completely and leaves no
 * marker claiming success.
 *
 * <p>Dates are generated relative to an injected {@link Clock}, so the dataset stays
 * useful whenever the application is started, and a fixed random seed keeps generation
 * reproducible.
 */
@Component
public class DemoDataGenerator {

    private static final Logger log = LoggerFactory.getLogger(DemoDataGenerator.class);
    private static final ZoneId UK = ZoneId.of("Europe/London");

    /** Documented in the README. Local demo only — never production credentials. */
    public static final String ADMIN_EMAIL = "admin@giveday.local";
    public static final String ADMIN_PASSWORD = "DemoAdmin123!";
    /**
     * How many completed sessions the headline demo volunteer is left able to review.
     *
     * <p>Greater than one on purpose. Reviewing is once per booking, so a pool of one is
     * consumed by the first person or test that uses the feature, and the "leave a review"
     * screen is then empty until the database is rebuilt.
     */
    private static final int DEMO_VOLUNTEER_REVIEWABLE = 4;

    public static final String VOLUNTEER_EMAIL = "volunteer@giveday.local";
    public static final String VOLUNTEER_PASSWORD = "DemoVolunteer123!";
    public static final String ORGANISATION_EMAIL = "organisation@giveday.local";
    public static final String ORGANISATION_PASSWORD = "DemoOrganisation123!";
    public static final String GENERIC_PASSWORD = "DemoPassword123!";

    private final ModerationActionRepository moderationActionRepository;
    private final AppUserRepository userRepository;
    private final VolunteerProfileRepository profileRepository;
    private final UserNotificationPreferenceRepository preferenceRepository;
    private final OrganisationRepository organisationRepository;
    private final OrganisationMemberRepository memberRepository;
    private final OpportunityRepository opportunityRepository;
    private final OpportunitySlotRepository slotRepository;
    private final OpportunitySkillRepository skillRepository;
    private final OpportunityImageRepository opportunityImageRepository;
    private final MediaAssetRepository mediaRepository;
    private final BookingRepository bookingRepository;
    private final WaitlistEntryRepository waitlistRepository;
    private final AvailabilityPostRepository availabilityPostRepository;
    private final InvitationRepository invitationRepository;
    private final ConversationRepository conversationRepository;
    private final ConversationParticipantRepository participantRepository;
    private final MessageRepository messageRepository;
    private final ReviewRepository reviewRepository;
    private final FavouriteOpportunityRepository favouriteOpportunityRepository;
    private final FavouriteOrganisationRepository favouriteOrganisationRepository;
    private final SavedSearchRepository savedSearchRepository;
    private final NotificationRepository notificationRepository;
    private final ContentReportRepository reportRepository;
    private final ReportReasonRepository reportReasonRepository;
    private final ActivityTypeRepository activityTypeRepository;
    private final CauseTypeRepository causeTypeRepository;
    private final PhysicalLevelRepository physicalLevelRepository;
    private final AppSeedRunRepository seedRunRepository;
    private final PasswordEncoder passwordEncoder;
    private final PlaceholderImageGenerator imageGenerator;
    private final MediaStorage mediaStorage;
    private final GiveDayProperties properties;
    private final Clock clock;

    private Random random;
    private Map<String, ActivityType> activityTypes;
    private Map<String, CauseType> causeTypes;
    private Map<String, PhysicalLevel> physicalLevels;

    public DemoDataGenerator(ModerationActionRepository moderationActionRepository,
                              AppUserRepository userRepository,
                             VolunteerProfileRepository profileRepository,
                             UserNotificationPreferenceRepository preferenceRepository,
                             OrganisationRepository organisationRepository,
                             OrganisationMemberRepository memberRepository,
                             OpportunityRepository opportunityRepository,
                             OpportunitySlotRepository slotRepository,
                             OpportunitySkillRepository skillRepository,
                             OpportunityImageRepository opportunityImageRepository,
                             MediaAssetRepository mediaRepository,
                             BookingRepository bookingRepository,
                             WaitlistEntryRepository waitlistRepository,
                             AvailabilityPostRepository availabilityPostRepository,
                             InvitationRepository invitationRepository,
                             ConversationRepository conversationRepository,
                             ConversationParticipantRepository participantRepository,
                             MessageRepository messageRepository,
                             ReviewRepository reviewRepository,
                             FavouriteOpportunityRepository favouriteOpportunityRepository,
                             FavouriteOrganisationRepository favouriteOrganisationRepository,
                             SavedSearchRepository savedSearchRepository,
                             NotificationRepository notificationRepository,
                             ContentReportRepository reportRepository,
                             ReportReasonRepository reportReasonRepository,
                             ActivityTypeRepository activityTypeRepository,
                             CauseTypeRepository causeTypeRepository,
                             PhysicalLevelRepository physicalLevelRepository,
                             AppSeedRunRepository seedRunRepository,
                             PasswordEncoder passwordEncoder,
                             PlaceholderImageGenerator imageGenerator,
                             MediaStorage mediaStorage,
                             GiveDayProperties properties,
                             Clock clock) {
        this.moderationActionRepository = moderationActionRepository;
        this.userRepository = userRepository;
        this.profileRepository = profileRepository;
        this.preferenceRepository = preferenceRepository;
        this.organisationRepository = organisationRepository;
        this.memberRepository = memberRepository;
        this.opportunityRepository = opportunityRepository;
        this.slotRepository = slotRepository;
        this.skillRepository = skillRepository;
        this.opportunityImageRepository = opportunityImageRepository;
        this.mediaRepository = mediaRepository;
        this.bookingRepository = bookingRepository;
        this.waitlistRepository = waitlistRepository;
        this.availabilityPostRepository = availabilityPostRepository;
        this.invitationRepository = invitationRepository;
        this.conversationRepository = conversationRepository;
        this.participantRepository = participantRepository;
        this.messageRepository = messageRepository;
        this.reviewRepository = reviewRepository;
        this.favouriteOpportunityRepository = favouriteOpportunityRepository;
        this.favouriteOrganisationRepository = favouriteOrganisationRepository;
        this.savedSearchRepository = savedSearchRepository;
        this.notificationRepository = notificationRepository;
        this.reportRepository = reportRepository;
        this.reportReasonRepository = reportReasonRepository;
        this.activityTypeRepository = activityTypeRepository;
        this.causeTypeRepository = causeTypeRepository;
        this.physicalLevelRepository = physicalLevelRepository;
        this.seedRunRepository = seedRunRepository;
        this.passwordEncoder = passwordEncoder;
        this.imageGenerator = imageGenerator;
        this.mediaStorage = mediaStorage;
        this.properties = properties;
        this.clock = clock;
    }

    /**
     * Creates the whole dataset and records the seed marker, all in one transaction.
     *
     * <p>{@code REQUIRES_NEW} so the seed commits or rolls back as a unit regardless of
     * what the caller is doing.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void generate() {
        long startedAt = System.currentTimeMillis();
        random = new Random(properties.demoData().randomSeed());
        loadReferenceData();

        log.info("Creating demo data...");

        AppUser admin = createDemoAdmin();
        List<AppUser> volunteers = createVolunteers();
        List<Organisation> organisations = createOrganisations();
        List<AppUser> organisationUsers = createOrganisationUsers(organisations);

        List<Opportunity> opportunities = createOpportunities(organisations);
        List<OpportunitySlot> futureSlots = new ArrayList<>();
        List<OpportunitySlot> pastSlots = new ArrayList<>();
        createSlots(opportunities, futureSlots, pastSlots);

        List<Booking> bookings = createBookings(opportunities, futureSlots, pastSlots, volunteers);
        createWaitlistEntries(futureSlots, volunteers);
        List<AvailabilityPost> posts = createAvailabilityPosts(volunteers);
        createInvitations(organisations, opportunities, posts, organisationUsers);
        createConversationsAndMessages(bookings);
        createReviews(bookings, organisationUsers);
        createFavourites(volunteers, opportunities, organisations);
        createSavedSearches(volunteers);
        createNotifications(volunteers);
        createReports(volunteers, opportunities, organisations);
        createModerationHistory(admin, organisations, opportunities, posts);
        AppSeedRun run = new AppSeedRun();
        run.setSeedId(properties.demoData().seedId());
        run.setSeedVersion(properties.demoData().seedVersion());
        run.setCompletedAt(Instant.now(clock));
        seedRunRepository.save(run);

        log.info("Demo data created in {}ms: {} organisations, {} opportunities, {} slots, {} bookings",
                System.currentTimeMillis() - startedAt, organisations.size(), opportunities.size(),
                futureSlots.size() + pastSlots.size(), bookings.size());
        logCredentials();
    }

    /**
     * Writes the audit trail behind the decisions the seed has already made.
     *
     * <p>Without this the administration area's audit screen demonstrates as empty, which is
     * misleading: every organisation, opportunity and post above reached its status through
     * a decision somebody supposedly took, and the trail is the record of that. Dates are
     * derived from the injected {@link Clock} and the seeded random, so a run stays
     * reproducible.
     */
    private void createModerationHistory(AppUser admin,
                                         List<Organisation> organisations,
                                         List<Opportunity> opportunities,
                                         List<AvailabilityPost> posts) {
        Instant now = Instant.now(clock);
        for (Organisation organisation : organisations) {
            ModerationActionType action = switch (organisation.getStatus()) {
                case VERIFIED -> ModerationActionType.APPROVE;
                case REJECTED -> ModerationActionType.REJECT;
                case SUSPENDED -> ModerationActionType.SUSPEND;
                default -> null;
            };
            if (action == null) {
                continue; // Still a draft or awaiting review: nobody has decided anything yet.
            }
            record(admin, "ORGANISATION", organisation.getId(), action,
                    OrganisationStatus.PENDING_VERIFICATION.name(), organisation.getStatus().name(),
                    reasonFor(action, "organisation"),
                    now.minus(30 + random.nextInt(30), ChronoUnit.DAYS));
        }
        for (Opportunity opportunity : opportunities) {
            ModerationActionType action = switch (opportunity.getModerationStatus()) {
                case APPROVED, NEEDS_RECONFIRMATION -> ModerationActionType.APPROVE;
                case REJECTED -> ModerationActionType.REJECT;
                case CHANGES_REQUESTED -> ModerationActionType.REQUEST_CHANGES;
                case ARCHIVED -> ModerationActionType.ARCHIVE;
                default -> null;
            };
            if (action == null) {
                continue;
            }
            record(admin, "OPPORTUNITY", opportunity.getId(), action,
                    ModerationStatus.PENDING_APPROVAL.name(), opportunity.getModerationStatus().name(),
                    opportunity.getModerationReason() != null
                            ? opportunity.getModerationReason()
                            : reasonFor(action, "opportunity"),
                    now.minus(20 + random.nextInt(25), ChronoUnit.DAYS));
        }
        for (AvailabilityPost post : posts) {
            ModerationActionType action = switch (post.getStatus()) {
                case APPROVED -> ModerationActionType.APPROVE;
                case REJECTED -> ModerationActionType.REJECT;
                case CHANGES_REQUESTED -> ModerationActionType.REQUEST_CHANGES;
                default -> null;
            };
            if (action == null) {
                continue;
            }
            record(admin, "AVAILABILITY_POST", post.getId(), action,
                    AvailabilityPostStatus.PENDING_APPROVAL.name(), post.getStatus().name(),
                    reasonFor(action, "availability post"),
                    now.minus(5 + random.nextInt(20), ChronoUnit.DAYS));
        }
    }
    private void record(AppUser admin, String entityType, UUID entityId, ModerationActionType action,
                        String previousState, String newState, String reason, Instant when) {
        ModerationAction entry = new ModerationAction();
        entry.setAdmin(admin);
        entry.setEntityType(entityType);
        entry.setEntityId(entityId);
        entry.setAction(action);
        entry.setPreviousState(previousState);
        entry.setNewState(newState);
        entry.setReason(reason);
        entry.setCreatedAt(when);
        moderationActionRepository.save(entry);
    }
    private String reasonFor(ModerationActionType action, String subject) {
        return switch (action) {
            case APPROVE -> "Checked and approved: this " + subject + " meets the listing standards.";
            case REJECT -> "Rejected: this " + subject + " did not meet the listing standards.";
            case REQUEST_CHANGES -> "Changes requested before this " + subject + " can be published.";
            case ARCHIVE -> "Archived at the organisation's request.";
            case SUSPEND -> "Suspended pending further checks.";
            default -> null;
        };
    }

    // ------------------------------------------------------------------ users

    /**
     * The demo administrator.
     *
     * <p>An account may already exist at this address — most obviously when
     * {@code BOOTSTRAP_ADMIN_EMAIL} names it — so it is adopted rather than inserted a
     * second time, which would violate the unique email index and abort the whole seed.
     */
    private AppUser createDemoAdmin() {
        AppUser admin = userRepository.findByEmailIgnoreCase(ADMIN_EMAIL)
                .orElseGet(() -> newUser(ADMIN_EMAIL, "Demo Administrator", ADMIN_PASSWORD));

        // Make sure the documented demo password works whichever component created it.
        admin.setPasswordHash(passwordEncoder.encode(ADMIN_PASSWORD));
        admin.setDisplayName("Demo Administrator");
        admin.setEmailVerified(true);
        admin.setStatus(AccountStatus.ACTIVE);
        admin.getPlatformRoles().add(PlatformRole.PLATFORM_ADMIN);
        admin.getPlatformRoles().add(PlatformRole.VOLUNTEER);

        if (preferenceRepository.findById(admin.getId()).isEmpty()) {
            UserNotificationPreference preference = new UserNotificationPreference();
            preference.setUser(admin);
            preferenceRepository.save(preference);
        }
        if (profileRepository.findById(admin.getId()).isEmpty()) {
            VolunteerProfile profile = new VolunteerProfile();
            profile.setUser(admin);
            profileRepository.save(profile);
        }
        return userRepository.save(admin);
    }

    private List<AppUser> createVolunteers() {
        List<AppUser> volunteers = new ArrayList<>();

        // The documented demo volunteer, so the README credentials always work.
        AppUser headline = newUser(VOLUNTEER_EMAIL, "Demo Volunteer", VOLUNTEER_PASSWORD);
        userRepository.save(headline);
        createProfile(headline, DemoCatalogue.TOWNS.get(1), true);
        volunteers.add(headline);

        for (int i = 0; i < 40; i++) {
            String name = personName(i);
            AppUser user = newUser("volunteer" + (i + 1) + "@giveday.local", name, GENERIC_PASSWORD);
            userRepository.save(user);
            createProfile(user, pick(DemoCatalogue.TOWNS), random.nextInt(10) < 6);
            volunteers.add(user);
        }
        return volunteers;
    }

    private void createProfile(AppUser user, DemoCatalogue.Town town, boolean discoverable) {
        VolunteerProfile profile = profileRepository.findById(user.getId())
                .orElseGet(() -> {
                    VolunteerProfile created = new VolunteerProfile();
                    created.setUser(user);
                    return created;
                });
        profile.setHomeTown(town.name());
        profile.setPostcodeArea(town.postcodeArea());
        profile.setLatitude(jitter(town.latitude()));
        profile.setLongitude(jitter(town.longitude()));
        profile.setTravelRadiusKm(10 + random.nextInt(40));
        profile.setBio("Happy to help with practical, outdoor work at weekends.");
        profile.setDiscoverable(discoverable);
        profile.setShareContactWithVerified(false);
        profile.setParticipateInReputation(true);
        profileRepository.save(profile);
    }

    private List<Organisation> createOrganisations() {
        List<Organisation> organisations = new ArrayList<>();
        List<String> names = DemoCatalogue.ORGANISATION_NAMES;

        for (int i = 0; i < names.size(); i++) {
            DemoCatalogue.Town town = DemoCatalogue.TOWNS.get(i % DemoCatalogue.TOWNS.size());

            // Most are verified so the marketplace looks alive; a few sit in other states
            // so the admin queues and the "not yet verified" UI are demonstrable.
            OrganisationStatus status;
            if (i < 19) {
                status = OrganisationStatus.VERIFIED;
            } else if (i < 22) {
                status = OrganisationStatus.PENDING_VERIFICATION;
            } else if (i == 22) {
                status = OrganisationStatus.CHANGES_REQUESTED;
            } else if (i == 23) {
                status = OrganisationStatus.DRAFT;
            } else {
                status = OrganisationStatus.SUSPENDED;
            }

            Organisation organisation = new Organisation();
            organisation.setName(names.get(i));
            organisation.setSlug(slugify(names.get(i)));
            organisation.setDescription("We are a volunteer-led organisation working in and around "
                    + town.name() + ". Our volunteers are the reason anything happens at all, and we "
                    + "try hard to make sessions welcoming, useful and clearly organised.");
            organisation.setWebsite("https://example.org/" + slugify(names.get(i)));
            organisation.setOrganisationType(i % 5 == 0
                    ? OrganisationType.COMMUNITY_GROUP : OrganisationType.CHARITY);
            organisation.setCharityNumber(String.valueOf(1000000 + random.nextInt(899999)));
            organisation.setPublicEmail("hello@" + slugify(names.get(i)) + ".example.org");
            organisation.setPublicTelephone("0" + (1000 + random.nextInt(8999)) + " " + (100000 + random.nextInt(899999)));
            organisation.setShowPublicEmail(true);
            organisation.setShowPublicTelephone(i % 3 == 0);
            organisation.setAddressLine1((10 + random.nextInt(90)) + " Example Street");
            organisation.setCity(town.name());
            organisation.setPostcode(town.postcodeArea() + " " + (1 + random.nextInt(9)) + "AA");
            organisation.setLatitude(jitter(town.latitude()));
            organisation.setLongitude(jitter(town.longitude()));
            organisation.setStatus(status);

            Instant now = Instant.now(clock);
            if (status == OrganisationStatus.VERIFIED) {
                organisation.setVerificationSubmittedAt(now.minus(90, ChronoUnit.DAYS));
                organisation.setVerifiedAt(now.minus(85, ChronoUnit.DAYS));
                organisation.setLastConfirmedAt(now.minus(20, ChronoUnit.DAYS));
            } else if (status == OrganisationStatus.PENDING_VERIFICATION) {
                organisation.setVerificationSubmittedAt(now.minus(2 + random.nextInt(8), ChronoUnit.DAYS));
            } else if (status == OrganisationStatus.CHANGES_REQUESTED) {
                organisation.setVerificationSubmittedAt(now.minus(12, ChronoUnit.DAYS));
                organisation.setVerificationNotes("Please add a charity registration number and a "
                        + "contact telephone number.");
            }

            organisationRepository.save(organisation);
            attachOrganisationLogo(organisation);
            organisations.add(organisation);
        }
        return organisations;
    }

    private List<AppUser> createOrganisationUsers(List<Organisation> organisations) {
        List<AppUser> staff = new ArrayList<>();

        // The documented demo organisation admin belongs to the first verified organisation.
        AppUser headline = newUser(ORGANISATION_EMAIL, "Demo Organisation Admin", ORGANISATION_PASSWORD);
        headline.getPlatformRoles().add(PlatformRole.ORGANISATION);
        userRepository.save(headline);
        addMember(organisations.get(0), headline, OrganisationRole.ADMIN);
        staff.add(headline);

        for (int i = 0; i < 40; i++) {
            Organisation organisation = organisations.get(i % organisations.size());
            AppUser user = newUser("orguser" + (i + 1) + "@giveday.local",
                    personName(i + 40), GENERIC_PASSWORD);
            user.getPlatformRoles().add(PlatformRole.ORGANISATION);
            userRepository.save(user);
            addMember(organisation, user, i % 3 == 0 ? OrganisationRole.ADMIN : OrganisationRole.MEMBER);
            staff.add(user);
        }

        // Guarantee every organisation has at least one administrator.
        for (Organisation organisation : organisations) {
            long admins = memberRepository.countByOrganisationIdAndOrgRoleAndStatus(
                    organisation.getId(), OrganisationRole.ADMIN, MembershipStatus.ACTIVE);
            if (admins == 0) {
                AppUser user = newUser("orgadmin-" + organisation.getSlug() + "@giveday.local",
                        personName(random.nextInt(40)), GENERIC_PASSWORD);
                user.getPlatformRoles().add(PlatformRole.ORGANISATION);
                userRepository.save(user);
                addMember(organisation, user, OrganisationRole.ADMIN);
                staff.add(user);
            }
        }
        return staff;
    }

    private void addMember(Organisation organisation, AppUser user, OrganisationRole role) {
        OrganisationMember member = new OrganisationMember();
        member.setOrganisation(organisation);
        member.setUser(user);
        member.setOrgRole(role);
        member.setStatus(MembershipStatus.ACTIVE);
        memberRepository.save(member);
    }

    // ------------------------------------------------------------------ opportunities

    private List<Opportunity> createOpportunities(List<Organisation> organisations) {
        List<Organisation> verified = organisations.stream()
                .filter(organisation -> organisation.getStatus() == OrganisationStatus.VERIFIED)
                .toList();

        List<Opportunity> opportunities = new ArrayList<>();
        int total = 78;

        for (int i = 0; i < total; i++) {
            DemoCatalogue.OpportunityTemplate template =
                    DemoCatalogue.TEMPLATES.get(i % DemoCatalogue.TEMPLATES.size());
            Organisation organisation = verified.get(i % verified.size());
            DemoCatalogue.Town town = DemoCatalogue.TOWNS.get(i % DemoCatalogue.TOWNS.size());

            // A spread of moderation states so every queue and every UI state is demonstrable.
            ModerationStatus status;
            if (i < 60) {
                status = ModerationStatus.APPROVED;
            } else if (i < 68) {
                status = ModerationStatus.PENDING_APPROVAL;
            } else if (i < 71) {
                status = ModerationStatus.DRAFT;
            } else if (i < 73) {
                status = ModerationStatus.CHANGES_REQUESTED;
            } else if (i < 75) {
                status = ModerationStatus.NEEDS_RECONFIRMATION;
            } else if (i < 77) {
                status = ModerationStatus.REJECTED;
            } else {
                status = ModerationStatus.ARCHIVED;
            }

            Opportunity opportunity = new Opportunity();
            opportunity.setOrganisation(organisation);
            opportunity.setTitle(template.title() + " in " + town.name());
            opportunity.setSummary(template.summary());
            opportunity.setDescription(template.description());
            opportunity.setWhatYouWillDo(template.whatYouWillDo());
            opportunity.setImpactDescription(template.impact());
            opportunity.setScheduleType(i % 3 == 0 ? ScheduleType.RECURRING : ScheduleType.ONE_OFF);
            opportunity.setEnvironment(EnvironmentType.valueOf(template.environment()));
            opportunity.setPhysicalLevel(physicalLevels.get(template.physicalLevel()));
            opportunity.setCorporateFriendly(template.corporateFriendly());
            opportunity.setWheelchairAccessible(template.wheelchairAccessible());
            opportunity.setMinimumAge(template.activityCode().equals("MENTORING") ? 21 : 16 + (i % 3));
            opportunity.setUnder18WithAdult(i % 4 == 0);
            opportunity.setDbsRequired(template.activityCode().equals("MENTORING")
                    || template.activityCode().equals("BEFRIENDING"));
            opportunity.setTrainingRequired(i % 5 == 0);
            opportunity.setTrainingDetails(i % 5 == 0
                    ? "A 30 minute induction on arrival covers everything you need." : null);
            opportunity.setEquipmentProvided("Gloves, tools and hi-vis are provided.");
            opportunity.setWhatToBring("Sturdy shoes, a water bottle, and clothes you do not mind getting dirty.");
            opportunity.setWhatWeProvide("Tools, safety equipment and a full briefing.");
            opportunity.setRefreshmentsInfo(i % 2 == 0
                    ? "Tea, coffee and biscuits throughout. Bring your own lunch."
                    : "A hot lunch is provided for everyone volunteering on the day.");
            opportunity.setToiletsInfo(template.environment().equals("OUTDOOR")
                    ? "Portable toilets on site." : "Accessible toilets in the building.");
            opportunity.setAccessibilityInfo(template.wheelchairAccessible()
                    ? "The site is step-free throughout and there are seated tasks available."
                    : "The ground is uneven in places, so parts of the site are difficult to reach.");
            opportunity.setParkingAvailable(i % 3 != 0);
            opportunity.setParkingInfo(i % 3 != 0
                    ? "Free parking on site for up to fifteen cars." : "No parking on site.");
            opportunity.setPublicTransportNearby(true);
            opportunity.setPublicTransportInfo("A ten minute walk from the nearest station.");
            opportunity.setWeatherDependent(template.environment().equals("OUTDOOR"));
            opportunity.setExpensesCovered(i % 4 == 0);
            opportunity.setExpensesInfo(i % 4 == 0
                    ? "Reasonable travel expenses reimbursed on production of a receipt." : null);

            // A mix of cost types, mostly free.
            if (i % 11 == 0) {
                opportunity.setCostType(CostType.PER_PERSON);
                opportunity.setCostAmount(new BigDecimal("8.00"));
                opportunity.setCostDescription("Covers materials and refreshments for the day.");
            } else if (i % 7 == 0) {
                opportunity.setCostType(CostType.OPTIONAL_DONATION);
                opportunity.setCostDescription("A donation is welcome but entirely optional.");
            } else {
                opportunity.setCostType(CostType.FREE);
            }

            opportunity.setMinGroupSize(template.minGroup());
            opportunity.setMaxGroupSize(template.maxGroup());
            opportunity.setMinNoticeDays(i % 4);
            opportunity.setContactViaPlatform(true);
            opportunity.setVenueName(town.name() + " " + (i % 2 == 0 ? "Community Hub" : "Volunteer Centre"));
            opportunity.setAddressLine1((10 + random.nextInt(90)) + " Example Road");
            opportunity.setCity(town.name());
            opportunity.setPostcode(town.postcodeArea() + " " + (1 + random.nextInt(9)) + "BB");

            boolean remote = "REMOTE".equals(template.environment());
            opportunity.setRemote(remote);
            if (remote) {
                opportunity.setLatitude(null);
                opportunity.setLongitude(null);
                opportunity.setVenueName(null);
                opportunity.setAddressLine1(null);
            } else {
                opportunity.setLatitude(jitter(town.latitude()));
                opportunity.setLongitude(jitter(town.longitude()));
            }

            ActivityType activity = activityTypes.get(template.activityCode());
            CauseType cause = causeTypes.get(template.causeCode());
            if (activity != null) {
                opportunity.getActivityTypes().add(activity);
            }
            if (cause != null) {
                opportunity.getCauseTypes().add(cause);
            }
            // A second activity on some listings, so multi-select filtering is demonstrable.
            if (i % 3 == 0) {
                ActivityType extra = activityTypes.get("EVENTS");
                if (extra != null) {
                    opportunity.getActivityTypes().add(extra);
                }
            }

            opportunity.setModerationStatus(status);
            Instant now = Instant.now(clock);
            if (status == ModerationStatus.APPROVED) {
                opportunity.setSubmittedAt(now.minus(40, ChronoUnit.DAYS));
                opportunity.setPublishedAt(now.minus(38, ChronoUnit.DAYS));
                opportunity.setLastAvailabilityConfirmedAt(now.minus(random.nextInt(60), ChronoUnit.DAYS));
            } else if (status == ModerationStatus.PENDING_APPROVAL) {
                opportunity.setSubmittedAt(now.minus(1 + random.nextInt(6), ChronoUnit.DAYS));
            } else if (status == ModerationStatus.NEEDS_RECONFIRMATION) {
                opportunity.setPublishedAt(now.minus(200, ChronoUnit.DAYS));
                opportunity.setLastAvailabilityConfirmedAt(now.minus(120, ChronoUnit.DAYS));
            } else if (status == ModerationStatus.CHANGES_REQUESTED) {
                opportunity.setSubmittedAt(now.minus(9, ChronoUnit.DAYS));
                opportunity.setModerationReason("Please clarify the minimum age and add parking details.");
            } else if (status == ModerationStatus.REJECTED) {
                opportunity.setSubmittedAt(now.minus(20, ChronoUnit.DAYS));
                opportunity.setModerationReason("This duplicates an existing listing from the same organisation.");
            } else if (status == ModerationStatus.ARCHIVED) {
                opportunity.setPublishedAt(now.minus(300, ChronoUnit.DAYS));
                opportunity.setArchivedAt(now.minus(30, ChronoUnit.DAYS));
            }

            opportunity.setSearchText(buildSearchText(opportunity));
            opportunityRepository.save(opportunity);

            addSkills(opportunity, template);
            attachOpportunityImage(opportunity);
            opportunities.add(opportunity);
        }
        return opportunities;
    }

    private void addSkills(Opportunity opportunity, DemoCatalogue.OpportunityTemplate template) {
        List<String> required = switch (template.activityCode()) {
            case "PROFESSIONAL_SKILLS" -> List.of("Professional qualification");
            case "DIGITAL_TECHNOLOGY" -> List.of("Patience with beginners");
            case "MENTORING" -> List.of("Active listening");
            default -> List.of();
        };
        List<String> optional = switch (template.activityCode()) {
            case "GARDENING", "CONSERVATION" -> List.of("Gardening experience");
            case "DIY" -> List.of("Bike maintenance", "General DIY");
            case "FOOD_DISTRIBUTION" -> List.of("Food hygiene certificate");
            default -> List.of("Teamwork");
        };

        for (String skill : required) {
            saveSkill(opportunity, skill, true);
        }
        for (String skill : optional) {
            saveSkill(opportunity, skill, false);
        }
    }

    private void saveSkill(Opportunity opportunity, String skill, boolean required) {
        OpportunitySkill entity = new OpportunitySkill();
        entity.setOpportunity(opportunity);
        entity.setSkill(skill);
        entity.setRequired(required);
        skillRepository.save(entity);
    }

    private String buildSearchText(Opportunity opportunity) {
        StringBuilder text = new StringBuilder();
        text.append(opportunity.getTitle()).append(' ')
                .append(opportunity.getSummary()).append(' ')
                .append(opportunity.getDescription()).append(' ')
                .append(opportunity.getOrganisation().getName()).append(' ');
        if (opportunity.getCity() != null) {
            text.append(opportunity.getCity()).append(' ');
        }
        opportunity.getActivityTypes().forEach(type -> text.append(type.getLabel()).append(' '));
        opportunity.getCauseTypes().forEach(type -> text.append(type.getLabel()).append(' '));
        return text.toString().trim();
    }

    /**
     * Future dates spread from tomorrow out to two months, plus some past dates so that
     * completed bookings, history and reviews have something to hang on.
     */
    private void createSlots(List<Opportunity> opportunities,
                             List<OpportunitySlot> futureSlots,
                             List<OpportunitySlot> pastSlots) {
        LocalDate today = LocalDate.ofInstant(Instant.now(clock), UK);
        int[] futureOffsets = { 1, 3, 7, 10, 14, 21, 30, 45, 60 };

        for (Opportunity opportunity : opportunities) {
            if (opportunity.getModerationStatus() == ModerationStatus.ARCHIVED) {
                continue;
            }

            int count = 3 + random.nextInt(4);
            for (int i = 0; i < count; i++) {
                int offset = futureOffsets[(i + opportunity.getTitle().length()) % futureOffsets.length];
                LocalDate date = today.plusDays(offset + random.nextInt(3));
                LocalTime start = LocalTime.of(9 + random.nextInt(3) * 3, 0);
                LocalTime end = start.plusHours(3 + random.nextInt(4));
                if (end.isAfter(LocalTime.of(21, 0))) {
                    end = LocalTime.of(21, 0);
                }
                if (!end.isAfter(start)) {
                    continue;
                }
                if (slotRepository.existsByOpportunityIdAndSlotDateAndStartTimeAndEndTime(
                        opportunity.getId(), date, start, end)) {
                    continue;
                }
                futureSlots.add(saveSlot(opportunity, date, start, end, 4 + random.nextInt(16)));
            }

            // Past dates only for approved listings, so history looks coherent.
            if (opportunity.getModerationStatus() == ModerationStatus.APPROVED && random.nextInt(10) < 6) {
                LocalDate past = today.minusDays(7 + random.nextInt(60));
                LocalTime start = LocalTime.of(10, 0);
                LocalTime end = LocalTime.of(15, 0);
                if (!slotRepository.existsByOpportunityIdAndSlotDateAndStartTimeAndEndTime(
                        opportunity.getId(), past, start, end)) {
                    pastSlots.add(saveSlot(opportunity, past, start, end, 8 + random.nextInt(8)));
                }
            }
        }
    }

    private OpportunitySlot saveSlot(Opportunity opportunity, LocalDate date, LocalTime start,
                                     LocalTime end, int capacity) {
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

    // ------------------------------------------------------------------ bookings

    private List<Booking> createBookings(List<Opportunity> opportunities,
                                         List<OpportunitySlot> futureSlots,
                                         List<OpportunitySlot> pastSlots,
                                         List<AppUser> volunteers) {
        List<Booking> bookings = new ArrayList<>();
        AppUser headlineVolunteer = volunteers.get(0);

        // Future bookings across the live statuses.
        List<OpportunitySlot> bookableFuture = futureSlots.stream()
                .filter(slot -> slot.getOpportunity().getModerationStatus() == ModerationStatus.APPROVED)
                .toList();

        for (int i = 0; i < Math.min(34, bookableFuture.size()); i++) {
            OpportunitySlot slot = bookableFuture.get(i);
            AppUser organiser = i < 4 ? headlineVolunteer : pick(volunteers);
            int partySize = clampParty(slot, 1 + random.nextInt(4));

            BookingStatus status;
            if (i % 5 == 0) {
                status = BookingStatus.REQUESTED;
            } else if (i % 5 == 1 || i % 5 == 2) {
                status = BookingStatus.ACCEPTED;
            } else if (i % 5 == 3) {
                status = BookingStatus.DECLINED;
            } else {
                status = BookingStatus.WITHDRAWN;
            }

            bookings.add(saveBooking(slot, organiser, partySize, status, i));
        }

        // Past bookings: completed, plus a cancellation and a no-show for variety.
        // A past session had a team on it, not one person. Several bookings per slot keeps the
        // history realistic and gives the reviews, reputation and volunteering-history screens
        // enough to show — one booking per slot left barely twenty sessions to review across
        // the whole demo.
        int reference = 100;
        for (int i = 0; i < pastSlots.size(); i++) {
            OpportunitySlot slot = pastSlots.get(i);
            int attendees = 2 + random.nextInt(3);
            int remaining = slot.getCapacity();

            // Distinct volunteers per slot: the same person cannot attend twice, and a
            // duplicate would sit oddly in their own history.
            List<AppUser> candidates = new ArrayList<>(volunteers);
            java.util.Collections.shuffle(candidates, random);
            if (i < 3) {
                // The headline demo volunteer keeps a visible history of their own.
                candidates.remove(headlineVolunteer);
                candidates.add(0, headlineVolunteer);
            }

            for (int seat = 0; seat < attendees && seat < candidates.size(); seat++) {
                int partySize = clampParty(slot, 1 + random.nextInt(3));
                if (partySize > remaining) {
                    break;
                }
                remaining -= partySize;

                BookingStatus status;
                if (reference % 11 == 6) {
                    status = BookingStatus.CANCELLED;
                } else if (reference % 11 == 7) {
                    status = BookingStatus.NO_SHOW;
                } else {
                    status = BookingStatus.COMPLETED;
                }
                bookings.add(saveBooking(slot, candidates.get(seat), partySize, status, reference++));
            }
        }
        return bookings;
    }

    private int clampParty(OpportunitySlot slot, int requested) {
        Opportunity opportunity = slot.getOpportunity();
        int party = Math.max(opportunity.getMinGroupSize(), requested);
        party = Math.min(party, opportunity.getMaxGroupSize());
        return Math.max(1, Math.min(party, slot.getCapacity()));
    }

    private Booking saveBooking(OpportunitySlot slot, AppUser organiser, int partySize,
                                BookingStatus status, int index) {
        Instant now = Instant.now(clock);

        Booking booking = new Booking();
        booking.setReference("GD-" + String.format("%06d", 100000 + index));
        booking.setOpportunity(slot.getOpportunity());
        booking.setSlot(slot);
        booking.setOrganiser(organiser);
        booking.setPartySize(partySize);
        booking.setStatus(status);
        booking.setRequestedAt(now.minus(10 + random.nextInt(20), ChronoUnit.DAYS));

        if (partySize > 1 && random.nextInt(10) < 6) {
            booking.setCompanyName(pick(DemoCatalogue.COMPANY_NAMES));
            booking.setTeamName(pick(DemoCatalogue.TEAM_NAMES));
        }
        booking.setVolunteerMessage(pick(DemoCatalogue.VOLUNTEER_MESSAGES));

        switch (status) {
            case ACCEPTED -> {
                booking.setAcceptedAt(now.minus(8, ChronoUnit.DAYS));
                booking.setOrganisationResponse(pick(DemoCatalogue.ORGANISATION_REPLIES));
            }
            case DECLINED -> {
                booking.setDeclinedAt(now.minus(7, ChronoUnit.DAYS));
                booking.setOrganisationResponse("Sorry, this date is already full. "
                        + "We have other dates coming up shortly.");
            }
            case WITHDRAWN -> booking.setWithdrawnAt(now.minus(6, ChronoUnit.DAYS));
            case CANCELLED -> {
                booking.setAcceptedAt(now.minus(20, ChronoUnit.DAYS));
                booking.setCancelledAt(now.minus(4, ChronoUnit.DAYS));
                booking.setCancellationReason("The session was called off because of flooding on site.");
            }
            case COMPLETED -> {
                booking.setAcceptedAt(now.minus(25, ChronoUnit.DAYS));
                booking.setOrganisationResponse(pick(DemoCatalogue.ORGANISATION_REPLIES));
                booking.setCompletedAt(now.minus(2, ChronoUnit.DAYS));
            }
            case NO_SHOW -> {
                booking.setAcceptedAt(now.minus(25, ChronoUnit.DAYS));
                booking.setCompletedAt(now.minus(2, ChronoUnit.DAYS));
            }
            default -> {
                // REQUESTED needs nothing beyond requestedAt.
            }
        }
        return bookingRepository.save(booking);
    }

    private void createWaitlistEntries(List<OpportunitySlot> futureSlots, List<AppUser> volunteers) {
        int created = 0;
        for (OpportunitySlot slot : futureSlots) {
            if (created >= 8) {
                break;
            }
            if (slot.getOpportunity().getModerationStatus() != ModerationStatus.APPROVED) {
                continue;
            }
            if (random.nextInt(10) < 8) {
                continue;
            }
            AppUser user = pick(volunteers);
            if (waitlistRepository.findBySlotIdAndUserId(slot.getId(), user.getId()).isPresent()) {
                continue;
            }
            WaitlistEntry entry = new WaitlistEntry();
            entry.setSlot(slot);
            entry.setUser(user);
            entry.setPartySize(1 + random.nextInt(3));
            entry.setStatus(WaitlistStatus.WAITING);
            waitlistRepository.save(entry);
            created++;
        }
    }

    // ------------------------------------------------------------------ reverse marketplace

    private List<AvailabilityPost> createAvailabilityPosts(List<AppUser> volunteers) {
        List<AvailabilityPost> posts = new ArrayList<>();
        LocalDate today = LocalDate.ofInstant(Instant.now(clock), UK);

        for (int i = 0; i < 20; i++) {
            AppUser creator = i == 0 ? volunteers.get(0) : pick(volunteers);
            DemoCatalogue.Town town = pick(DemoCatalogue.TOWNS);
            boolean team = i % 3 != 0;

            AvailabilityPost post = new AvailabilityPost();
            post.setCreator(creator);
            post.setPostType(team ? AvailabilityPostType.TEAM : AvailabilityPostType.INDIVIDUAL);
            post.setVolunteerCount(team ? 3 + random.nextInt(10) : 1);
            if (team) {
                post.setCompanyName(pick(DemoCatalogue.COMPANY_NAMES));
                post.setTeamName(pick(DemoCatalogue.TEAM_NAMES));
            }
            post.setLocationLabel(town.name());
            post.setPostcodeArea(town.postcodeArea());
            post.setLatitude(jitter(town.latitude()));
            post.setLongitude(jitter(town.longitude()));
            post.setTravelRadiusKm(10 + random.nextInt(40));
            post.setAvailableFrom(today.plusDays(3 + random.nextInt(20)));
            post.setAvailableTo(today.plusDays(40 + random.nextInt(60)));
            post.setEarliestStartTime(LocalTime.of(9, 0));
            post.setLatestFinishTime(LocalTime.of(17, 30));
            post.setTransportNotes(random.nextBoolean()
                    ? "We can drive and have space for tools." : "We would travel by train.");
            post.setBudgetPreference(i % 4 == 0
                    ? BudgetPreference.WILLING_TO_PAY : BudgetPreference.FREE_ONLY);
            post.setEnvironmentPreference(i % 3 == 0
                    ? EnvironmentPreference.OUTDOOR : EnvironmentPreference.ANY);
            post.setPhysicalPreference(i % 5 == 0
                    ? PhysicalPreference.LIGHT : PhysicalPreference.ANY);
            post.setIntroduction(pick(DemoCatalogue.AVAILABILITY_INTROS));
            post.setContactPreference(ContactPreference.PLATFORM);
            post.setExpiresAt(today.plusDays(60 + random.nextInt(60)));

            // Weekdays: most teams are available Monday to Friday.
            for (int day = 1; day <= (team ? 5 : 7); day++) {
                post.getWeekdays().add(day);
            }

            ActivityType activity = activityTypes.get(
                    List.of("GARDENING", "ENVIRONMENTAL_CLEANUP", "FOOD_BANK", "CONSERVATION",
                            "LOGISTICS").get(i % 5));
            if (activity != null) {
                post.getActivityTypes().add(activity);
            }
            CauseType cause = causeTypes.get(
                    List.of("ENVIRONMENT", "FOOD_INSECURITY", "HOMELESSNESS", "COMMUNITY",
                            "ANIMALS").get(i % 5));
            if (cause != null) {
                post.getCauseTypes().add(cause);
            }

            Instant now = Instant.now(clock);
            if (i < 14) {
                post.setStatus(AvailabilityPostStatus.APPROVED);
                post.setSubmittedAt(now.minus(10, ChronoUnit.DAYS));
                post.setApprovedAt(now.minus(9, ChronoUnit.DAYS));
            } else if (i < 18) {
                post.setStatus(AvailabilityPostStatus.PENDING_APPROVAL);
                post.setSubmittedAt(now.minus(1 + random.nextInt(4), ChronoUnit.DAYS));
            } else if (i == 18) {
                post.setStatus(AvailabilityPostStatus.DRAFT);
            } else {
                post.setStatus(AvailabilityPostStatus.EXPIRED);
                post.setExpiresAt(today.minusDays(5));
            }

            availabilityPostRepository.save(post);
            posts.add(post);
        }
        return posts;
    }

    private void createInvitations(List<Organisation> organisations, List<Opportunity> opportunities,
                                   List<AvailabilityPost> posts, List<AppUser> organisationUsers) {
        List<AvailabilityPost> approved = posts.stream()
                .filter(post -> post.getStatus() == AvailabilityPostStatus.APPROVED)
                .toList();
        List<Opportunity> approvedOpportunities = opportunities.stream()
                .filter(opportunity -> opportunity.getModerationStatus() == ModerationStatus.APPROVED)
                .toList();
        if (approved.isEmpty() || approvedOpportunities.isEmpty()) {
            return;
        }

        for (int i = 0; i < 9; i++) {
            AvailabilityPost post = approved.get(i % approved.size());
            Opportunity opportunity = approvedOpportunities.get(i % approvedOpportunities.size());
            AppUser inviter = organisationUsers.stream()
                    .filter(user -> memberRepository.findByOrganisationIdAndUserId(
                            opportunity.getOrganisation().getId(), user.getId()).isPresent())
                    .findFirst()
                    .orElse(organisationUsers.get(0));

            Invitation invitation = new Invitation();
            invitation.setOrganisation(opportunity.getOrganisation());
            invitation.setOpportunity(opportunity);
            invitation.setAvailabilityPost(post);
            invitation.setInvitedBy(inviter);
            invitation.setRecipient(post.getCreator());
            invitation.setMessage("We saw your availability post and think "
                    + opportunity.getTitle() + " would suit your group well. "
                    + "Would you like to join us?");
            invitation.setExpiresAt(Instant.now(clock)
                    .plus(properties.invitations().defaultTtlDays(), ChronoUnit.DAYS));

            if (i % 4 == 0) {
                invitation.setStatus(InvitationStatus.ACCEPTED);
                invitation.setRespondedAt(Instant.now(clock).minus(2, ChronoUnit.DAYS));
            } else if (i % 4 == 1) {
                invitation.setStatus(InvitationStatus.DECLINED);
                invitation.setRespondedAt(Instant.now(clock).minus(1, ChronoUnit.DAYS));
            } else {
                invitation.setStatus(InvitationStatus.PENDING);
            }
            invitationRepository.save(invitation);
        }
    }

    // ------------------------------------------------------------------ messaging

    private void createConversationsAndMessages(List<Booking> bookings) {
        List<Booking> withConversations = bookings.stream()
                .filter(booking -> booking.getStatus() == BookingStatus.ACCEPTED
                        || booking.getStatus() == BookingStatus.COMPLETED)
                .limit(14)
                .toList();

        for (Booking booking : withConversations) {
            Conversation conversation = new Conversation();
            conversation.setSubject(booking.getOpportunity().getTitle());
            conversation.setOrganisation(booking.getOpportunity().getOrganisation());
            conversation.setOpportunity(booking.getOpportunity());
            conversation.setBooking(booking);
            conversationRepository.save(conversation);

            addParticipant(conversation, booking.getOrganiser(), null);

            List<OrganisationMember> staff = memberRepository.findByOrganisationIdAndStatus(
                    booking.getOpportunity().getOrganisation().getId(), MembershipStatus.ACTIVE);
            AppUser staffMember = staff.isEmpty() ? null : staff.get(0).getUser();
            if (staffMember != null) {
                addParticipant(conversation, staffMember, booking.getOpportunity().getOrganisation());
            }

            Instant base = Instant.now(clock).minus(6, ChronoUnit.DAYS);
            Instant last = saveMessage(conversation, booking.getOrganiser(),
                    pick(DemoCatalogue.VOLUNTEER_MESSAGES), base);

            if (staffMember != null) {
                last = saveMessage(conversation, staffMember,
                        pick(DemoCatalogue.ORGANISATION_REPLIES), base.plus(4, ChronoUnit.HOURS));

                if (random.nextBoolean()) {
                    last = saveMessage(conversation, booking.getOrganiser(),
                            "That is great, thank you. See you on the day.",
                            base.plus(6, ChronoUnit.HOURS));
                }
            }
            conversation.setLastMessageAt(last);
        }
    }

    private void addParticipant(Conversation conversation, AppUser user, Organisation organisation) {
        ConversationParticipant participant = new ConversationParticipant();
        participant.setConversation(conversation);
        participant.setUser(user);
        participant.setOrganisation(organisation);
        participant.setJoinedAt(Instant.now(clock).minus(6, ChronoUnit.DAYS));
        participantRepository.save(participant);
    }

    private Instant saveMessage(Conversation conversation, AppUser sender, String body, Instant at) {
        Message message = new Message();
        message.setConversation(conversation);
        message.setSender(sender);
        message.setBody(body);
        message.setCreatedAt(at);
        messageRepository.save(message);
        return at;
    }

    // ------------------------------------------------------------------ reviews

    private void createReviews(List<Booking> bookings, List<AppUser> organisationUsers) {
        List<Booking> completed = bookings.stream()
                .filter(booking -> booking.getStatus() == BookingStatus.COMPLETED)
                .toList();

        Map<java.util.UUID, int[]> organisationTotals = new HashMap<>();
        Map<java.util.UUID, int[]> opportunityTotals = new HashMap<>();
        // Reserved unreviewed sessions for the headline demo volunteer. More than one,
        // because leaving exactly one makes the pool exhaustible: anyone who reviews it —
        // a developer clicking through, a demo, an automated test — empties the "leave a
        // review" screen until the database is rebuilt.
        int reservedForDemoVolunteer = 0;

        for (int i = 0; i < completed.size(); i++) {
            Booking booking = completed.get(i);

            // Some completed sessions are deliberately left unreviewed. Reviewing all of them
            // would leave the "leave a review" screen permanently empty, which misrepresents
            // the product in exactly the way an empty audit trail did: the feature exists,
            // but the demo never shows it.
            //
            // The headline demo volunteer is guaranteed several, because that is the account
            // the README tells a reviewer to sign in as — a screen that is only populated for
            // some anonymous seeded user demonstrates nothing.
            boolean isDemoVolunteer = VOLUNTEER_EMAIL.equals(booking.getOrganiser().getEmail());
            if (i % 4 == 3 || (isDemoVolunteer && reservedForDemoVolunteer < DEMO_VOLUNTEER_REVIEWABLE)) {
                if (isDemoVolunteer) {
                    reservedForDemoVolunteer++;
                }
                continue;
            }

            // Public review of the organisation, from the volunteer who organised the booking.
            int overall = 4 + (random.nextInt(10) < 7 ? 1 : 0);
            Review review = new Review();
            review.setBooking(booking);
            review.setDirection(ReviewDirection.VOLUNTEER_TO_ORGANISATION);
            review.setAuthor(booking.getOrganiser());
            review.setOrganisation(booking.getOpportunity().getOrganisation());
            review.setOpportunity(booking.getOpportunity());
            review.setSubject(null);
            review.setOverallRating(overall);
            review.setCommunicationRating(Math.min(5, overall + (random.nextBoolean() ? 0 : -1)));
            review.setOrganisationRating(Math.min(5, overall));
            review.setAccuracyRating(Math.min(5, overall));
            review.setComment(pick(DemoCatalogue.REVIEW_COMMENTS));
            // One suspended review so the moderation queue has something in it.
            review.setStatus(i == 3 ? ReviewStatus.SUSPENDED : ReviewStatus.PUBLISHED);
            reviewRepository.save(review);

            if (review.getStatus() == ReviewStatus.PUBLISHED) {
                organisationTotals.computeIfAbsent(review.getOrganisation().getId(),
                        key -> new int[2]);
                int[] orgTotal = organisationTotals.get(review.getOrganisation().getId());
                orgTotal[0] += overall;
                orgTotal[1] += 1;

                opportunityTotals.computeIfAbsent(review.getOpportunity().getId(),
                        key -> new int[2]);
                int[] oppTotal = opportunityTotals.get(review.getOpportunity().getId());
                oppTotal[0] += overall;
                oppTotal[1] += 1;
            }

            // Private reputation review of the volunteer, from the organisation.
            if (i % 2 == 0) {
                List<OrganisationMember> staff = memberRepository.findByOrganisationIdAndStatus(
                        booking.getOpportunity().getOrganisation().getId(), MembershipStatus.ACTIVE);
                if (!staff.isEmpty()) {
                    Review reputation = new Review();
                    reputation.setBooking(booking);
                    reputation.setDirection(ReviewDirection.ORGANISATION_TO_VOLUNTEER);
                    reputation.setAuthor(staff.get(0).getUser());
                    reputation.setOrganisation(booking.getOpportunity().getOrganisation());
                    reputation.setOpportunity(booking.getOpportunity());
                    reputation.setSubject(booking.getOrganiser());
                    reputation.setCommunicationRating(4 + random.nextInt(2));
                    reputation.setReliabilityRating(4 + random.nextInt(2));
                    reputation.setPreparednessRating(4 + random.nextInt(2));
                    reputation.setComment(pick(DemoCatalogue.VOLUNTEER_REPUTATION_COMMENTS));
                    reputation.setStatus(ReviewStatus.PUBLISHED);
                    reviewRepository.save(reputation);
                }
            }
        }

        organisationTotals.forEach((organisationId, totals) ->
                organisationRepository.findById(organisationId).ifPresent(organisation -> {
                    organisation.setRatingAverage(average(totals));
                    organisation.setRatingCount(totals[1]);
                }));
        opportunityTotals.forEach((opportunityId, totals) ->
                opportunityRepository.findById(opportunityId).ifPresent(opportunity -> {
                    opportunity.setRatingAverage(average(totals));
                    opportunity.setRatingCount(totals[1]);
                }));
    }

    private BigDecimal average(int[] totals) {
        if (totals[1] == 0) {
            return null;
        }
        return BigDecimal.valueOf(totals[0])
                .divide(BigDecimal.valueOf(totals[1]), 2, java.math.RoundingMode.HALF_UP);
    }

    // ------------------------------------------------------------------ personalisation

    private void createFavourites(List<AppUser> volunteers, List<Opportunity> opportunities,
                                  List<Organisation> organisations) {
        List<Opportunity> approved = opportunities.stream()
                .filter(opportunity -> opportunity.getModerationStatus() == ModerationStatus.APPROVED)
                .toList();
        List<Organisation> verified = organisations.stream()
                .filter(organisation -> organisation.getStatus() == OrganisationStatus.VERIFIED)
                .toList();
        if (approved.isEmpty() || verified.isEmpty()) {
            return;
        }

        for (int i = 0; i < 40; i++) {
            AppUser user = i < 5 ? volunteers.get(0) : pick(volunteers);
            Opportunity opportunity = approved.get(random.nextInt(approved.size()));
            if (!favouriteOpportunityRepository.existsByUserIdAndOpportunityId(
                    user.getId(), opportunity.getId())) {
                FavouriteOpportunity favourite = new FavouriteOpportunity();
                favourite.setUser(user);
                favourite.setOpportunity(opportunity);
                favouriteOpportunityRepository.save(favourite);
            }
        }

        for (int i = 0; i < 20; i++) {
            AppUser user = i < 3 ? volunteers.get(0) : pick(volunteers);
            Organisation organisation = verified.get(random.nextInt(verified.size()));
            if (favouriteOrganisationRepository
                    .findByUserIdAndOrganisationId(user.getId(), organisation.getId()).isEmpty()) {
                FavouriteOrganisation favourite = new FavouriteOrganisation();
                favourite.setUser(user);
                favourite.setOrganisation(organisation);
                favouriteOrganisationRepository.save(favourite);
            }
        }
    }

    private void createSavedSearches(List<AppUser> volunteers) {
        record Preset(String name, String location, Integer radius, Integer groupSize,
                      TimeOfDay time, boolean corporate, boolean alerts) {
        }
        List<Preset> presets = List.of(
                new Preset("Weekend gardening near me", "Manchester", 20, 2, null, false, true),
                new Preset("Corporate team days in Leeds", "Leeds", 30, 8, null, true, true),
                new Preset("Morning sessions in Bristol", "Bristol", 15, 1, TimeOfDay.MORNING, false, false),
                new Preset("Anything in Birmingham", "Birmingham", 25, null, null, false, true),
                new Preset("Full days for the whole team", "London", 20, 12, TimeOfDay.FULL_DAY, true, false));

        for (int i = 0; i < presets.size(); i++) {
            Preset preset = presets.get(i);
            AppUser user = i < 3 ? volunteers.get(0) : pick(volunteers);

            SavedSearch search = new SavedSearch();
            search.setUser(user);
            search.setName(preset.name());
            search.setLocationLabel(preset.location());
            search.setRadiusKm(preset.radius());
            search.setGroupSize(preset.groupSize());
            search.setTimeOfDay(preset.time());
            search.setCorporateFriendly(preset.corporate() ? Boolean.TRUE : null);
            search.setAlertsEnabled(preset.alerts());
            savedSearchRepository.save(search);
        }
    }

    private void createNotifications(List<AppUser> volunteers) {
        AppUser headline = volunteers.get(0);
        record Seed(String type, String title, String body, String link, boolean read) {
        }
        List<Seed> seeds = List.of(
                new Seed("BOOKING_ACCEPTED", "Your booking is confirmed",
                        "Community garden morning in Manchester on Saturday.", "/my/bookings", false),
                new Seed("MESSAGE_RECEIVED", "New message",
                        "Riverbank Conservation Trust replied to your question.", "/messages", false),
                new Seed("SAVED_SEARCH_MATCH", "3 new opportunities match your saved search",
                        "Weekend gardening near me", "/my/saved-searches", false),
                new Seed("REVIEW_REQUESTED", "How did it go?",
                        "Leave a review for Canal clean-up day.", "/my/reviews", true),
                new Seed("BOOKING_REMINDER", "Your volunteering day is next week",
                        "Food bank sorting and packing on Thursday.", "/my/bookings", true));

        for (Seed seed : seeds) {
            Notification notification = new Notification();
            notification.setUser(headline);
            notification.setType(seed.type());
            notification.setTitle(seed.title());
            notification.setBody(seed.body());
            notification.setLinkUrl(seed.link());
            notification.setCreatedAt(Instant.now(clock).minus(random.nextInt(72), ChronoUnit.HOURS));
            if (seed.read()) {
                notification.setReadAt(Instant.now(clock).minus(1, ChronoUnit.HOURS));
            }
            notificationRepository.save(notification);
        }

        // A few for other volunteers, so the admin view is not one-sided.
        for (int i = 0; i < 12; i++) {
            AppUser user = pick(volunteers);
            Notification notification = new Notification();
            notification.setUser(user);
            notification.setType("BOOKING_REQUESTED");
            notification.setTitle("Your request was sent");
            notification.setBody("The organisation will respond shortly.");
            notification.setLinkUrl("/my/bookings");
            notification.setCreatedAt(Instant.now(clock).minus(random.nextInt(200), ChronoUnit.HOURS));
            notificationRepository.save(notification);
        }
    }

    private void createReports(List<AppUser> volunteers, List<Opportunity> opportunities,
                               List<Organisation> organisations) {
        List<ReportReason> reasons = reportReasonRepository.findByActiveTrueOrderBySortOrderAsc();
        if (reasons.isEmpty() || opportunities.isEmpty()) {
            return;
        }
        List<Opportunity> approved = opportunities.stream()
                .filter(opportunity -> opportunity.getModerationStatus() == ModerationStatus.APPROVED)
                .toList();
        if (approved.isEmpty()) {
            return;
        }

        for (int i = 0; i < 6; i++) {
            ContentReport report = new ContentReport();
            report.setReporter(pick(volunteers));
            report.setEntityType(ReportEntityType.OPPORTUNITY);
            report.setEntityId(approved.get(i % approved.size()).getId());
            report.setReason(reasons.get(i % reasons.size()));
            report.setDetails(pick(DemoCatalogue.REPORT_DETAILS));
            report.setStatus(switch (i % 4) {
                case 0 -> ReportStatus.OPEN;
                case 1 -> ReportStatus.INVESTIGATING;
                case 2 -> ReportStatus.ACTIONED;
                default -> ReportStatus.DISMISSED;
            });
            if (report.getStatus() == ReportStatus.ACTIONED
                    || report.getStatus() == ReportStatus.DISMISSED) {
                report.setAdminNotes("Reviewed by the moderation team.");
                report.setHandledAt(Instant.now(clock).minus(2, ChronoUnit.DAYS));
            }
            reportRepository.save(report);
        }
    }

    // ------------------------------------------------------------------ media

    private void attachOrganisationLogo(Organisation organisation) {
        MediaAsset asset = storeImage(organisation.getName(), "logo-" + organisation.getSlug(), 400, 400);
        organisation.setLogoMedia(asset);
    }

    private void attachOpportunityImage(Opportunity opportunity) {
        MediaAsset asset = storeImage(opportunity.getTitle(),
                "opp-" + opportunity.getId(), 1200, 800);
        // One pending image so the media moderation queue is demonstrable.
        if (opportunity.getTitle().hashCode() % 17 == 0) {
            asset.setModerationStatus(MediaModerationStatus.PENDING_APPROVAL);
        }

        OpportunityImage image = new OpportunityImage();
        image.setOpportunity(opportunity);
        image.setMedia(asset);
        image.setCaption(opportunity.getTitle());
        image.setSortOrder(0);
        image.setPrimaryImage(true);
        opportunityImageRepository.save(image);
    }

    private MediaAsset storeImage(String label, String seed, int width, int height) {
        byte[] full = imageGenerator.generate(label, seed, width, height);
        byte[] thumbnail = imageGenerator.generate(label, seed, 480, 320);

        String key = mediaStorage.store(full, "jpg");
        mediaStorage.storeAt(thumbnailKeyOf(key), thumbnail);

        MediaAsset asset = new MediaAsset();
        asset.setStorageKey(key);
        asset.setOriginalFilename(seed + ".jpg");
        asset.setContentType("image/jpeg");
        asset.setSizeBytes(full.length);
        asset.setWidth(width);
        asset.setHeight(height);
        asset.setModerationStatus(MediaModerationStatus.APPROVED);
        return mediaRepository.save(asset);
    }

    /** Mirrors the convention in {@code MediaService}: a {@code -thumb} suffix. */
    private String thumbnailKeyOf(String storageKey) {
        int dot = storageKey.lastIndexOf('.');
        return dot < 0 ? storageKey + "-thumb"
                : storageKey.substring(0, dot) + "-thumb" + storageKey.substring(dot);
    }

    // ------------------------------------------------------------------ helpers

    private void loadReferenceData() {
        activityTypes = new HashMap<>();
        activityTypeRepository.findAll().forEach(type -> activityTypes.put(type.getCode(), type));
        causeTypes = new HashMap<>();
        causeTypeRepository.findAll().forEach(type -> causeTypes.put(type.getCode(), type));
        physicalLevels = new HashMap<>();
        physicalLevelRepository.findAll().forEach(level -> physicalLevels.put(level.getCode(), level));

        if (activityTypes.isEmpty() || causeTypes.isEmpty() || physicalLevels.isEmpty()) {
            throw new IllegalStateException(
                    "Reference data is missing. Flyway must run before demo data is created.");
        }
    }

    private AppUser newUser(String email, String displayName, String password) {
        AppUser user = new AppUser();
        user.setEmail(email);
        user.setDisplayName(displayName);
        user.setPasswordHash(passwordEncoder.encode(password));
        user.setStatus(AccountStatus.ACTIVE);
        user.setEmailVerified(true);
        user.setTelephone("07700 " + (900000 + random.nextInt(99999)));
        user.getPlatformRoles().add(PlatformRole.VOLUNTEER);
        user.setLastLoginAt(Instant.now(clock).minus(random.nextInt(30), ChronoUnit.DAYS));
        userRepository.save(user);

        UserNotificationPreference preference = new UserNotificationPreference();
        preference.setUser(user);
        preferenceRepository.save(preference);

        // Registration always creates a profile row, so demo accounts get one too -
        // otherwise organisation and administrator accounts have no profile to open.
        VolunteerProfile profile = new VolunteerProfile();
        profile.setUser(user);
        profileRepository.save(profile);
        return user;
    }

    private String personName(int index) {
        return DemoCatalogue.FIRST_NAMES.get(index % DemoCatalogue.FIRST_NAMES.size())
                + " " + DemoCatalogue.LAST_NAMES.get((index * 7) % DemoCatalogue.LAST_NAMES.size());
    }

    /** Spreads demo points around a town centre so map pins do not stack exactly. */
    private BigDecimal jitter(double base) {
        double offset = (random.nextDouble() - 0.5) * 0.08;
        return BigDecimal.valueOf(base + offset).setScale(6, java.math.RoundingMode.HALF_UP);
    }

    private <T> T pick(List<T> values) {
        return values.get(random.nextInt(values.size()));
    }

    private String slugify(String value) {
        return value.toLowerCase(java.util.Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-|-$", "");
    }

    private void logCredentials() {
        log.warn("Demo accounts (LOCAL DEVELOPMENT ONLY - never production credentials):");
        log.warn("  Administrator:  {} / {}", ADMIN_EMAIL, ADMIN_PASSWORD);
        log.warn("  Volunteer:      {} / {}", VOLUNTEER_EMAIL, VOLUNTEER_PASSWORD);
        log.warn("  Organisation:   {} / {}", ORGANISATION_EMAIL, ORGANISATION_PASSWORD);
        log.warn("  Every other generated account uses: {}", GENERIC_PASSWORD);
    }
}
