package com.giveday.service;

import com.giveday.domain.AccountStatus;
import com.giveday.domain.AppUser;
import com.giveday.domain.MembershipStatus;
import com.giveday.domain.OrganisationRole;
import com.giveday.domain.UserNotificationPreference;
import com.giveday.domain.VolunteerProfile;
import com.giveday.dto.NotificationPreferencesResponse;
import com.giveday.dto.NotificationPreferencesUpdateRequest;
import com.giveday.dto.VolunteerProfileResponse;
import com.giveday.dto.VolunteerProfileUpdateRequest;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.UserNotificationPreferenceRepository;
import com.giveday.repository.VolunteerProfileRepository;
import com.giveday.search.UkLocationGazetteer;
import com.giveday.support.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * The volunteer's own profile, notification preferences, data export and account deletion.
 */
@Service
public class VolunteerProfileService {

    private static final Logger log = LoggerFactory.getLogger(VolunteerProfileService.class);

    private final AppUserRepository userRepository;
    private final VolunteerProfileRepository profileRepository;
    private final UserNotificationPreferenceRepository preferenceRepository;
    private final OrganisationMemberRepository memberRepository;
    private final ReferenceDataService referenceData;
    private final UkLocationGazetteer gazetteer;
    private final Clock clock;

    public VolunteerProfileService(AppUserRepository userRepository,
                                   VolunteerProfileRepository profileRepository,
                                   UserNotificationPreferenceRepository preferenceRepository,
                                   OrganisationMemberRepository memberRepository,
                                   ReferenceDataService referenceData,
                                   UkLocationGazetteer gazetteer,
                                   Clock clock) {
        this.userRepository = userRepository;
        this.profileRepository = profileRepository;
        this.preferenceRepository = preferenceRepository;
        this.memberRepository = memberRepository;
        this.referenceData = referenceData;
        this.gazetteer = gazetteer;
        this.clock = clock;
    }

    // Not read-only: the profile row is created on first use — see requireProfile.
    @Transactional
    public VolunteerProfileResponse get(UUID userId) {
        return toResponse(requireProfile(userId));
    }

    @Transactional
    public VolunteerProfileResponse update(UUID userId, VolunteerProfileUpdateRequest request) {
        VolunteerProfile profile = requireProfile(userId);
        AppUser user = profile.getUser();

        if (request.displayName() != null && !request.displayName().isBlank()) {
            user.setDisplayName(request.displayName().trim());
        }
        user.setTelephone(blankToNull(request.telephone()));

        profile.setHomeTown(blankToNull(request.homeTown()));
        profile.setPostcodeArea(blankToNull(request.postcodeArea()));
        profile.setBio(blankToNull(request.bio()));
        profile.setSkills(blankToNull(request.skills()));
        profile.setAccessibilityNotes(blankToNull(request.accessibilityNotes()));
        profile.setDiscoverable(request.discoverable());
        profile.setShareContactWithVerified(request.shareContactWithVerified());
        profile.setParticipateInReputation(request.participateInReputation());

        if (request.travelRadiusKm() != null) {
            if (request.travelRadiusKm() < 1 || request.travelRadiusKm() > 500) {
                throw ApiException.unprocessable("profile.travel_radius",
                        "Travel radius must be between 1 and 500 km");
            }
            profile.setTravelRadiusKm(request.travelRadiusKm());
        }

        // Coordinates are approximate and derived from the town or postcode area. A
        // precise home address is never collected.
        if (request.latitude() != null && request.longitude() != null) {
            profile.setLatitude(request.latitude());
            profile.setLongitude(request.longitude());
        } else {
            String lookup = profile.getPostcodeArea() != null ? profile.getPostcodeArea()
                    : profile.getHomeTown();
            gazetteer.resolve(lookup).ifPresent(place -> {
                profile.setLatitude(BigDecimal.valueOf(place.latitude()));
                profile.setLongitude(BigDecimal.valueOf(place.longitude()));
            });
        }

        if (request.activityTypeIds() != null) {
            profile.getActivityTypes().clear();
            profile.getActivityTypes().addAll(
                    referenceData.resolveActivityTypes(request.activityTypeIds()));
        }
        if (request.causeTypeIds() != null) {
            profile.getCauseTypes().clear();
            profile.getCauseTypes().addAll(referenceData.resolveCauseTypes(request.causeTypeIds()));
        }

        return toResponse(profile);
    }

    // Not read-only: the preference row is created on first use — see requirePreferences.
    @Transactional
    public NotificationPreferencesResponse getPreferences(UUID userId) {
        return toResponse(requirePreferences(userId));
    }

    @Transactional
    public NotificationPreferencesResponse updatePreferences(
            UUID userId, NotificationPreferencesUpdateRequest request) {
        UserNotificationPreference preference = requirePreferences(userId);
        preference.setEmailEnabled(request.emailEnabled());
        preference.setEmailBookings(request.emailBookings());
        preference.setEmailMessages(request.emailMessages());
        preference.setEmailInvitations(request.emailInvitations());
        preference.setEmailSavedSearches(request.emailSavedSearches());
        preference.setEmailReminders(request.emailReminders());
        preference.setEmailModeration(request.emailModeration());
        preference.setEmailReviews(request.emailReviews());
        preference.setUpdatedAt(Instant.now(clock));
        return toResponse(preference);
    }

    /**
     * Anonymises the account rather than deleting the row.
     *
     * <p>Bookings an organisation relied on, and the moderation audit trail, must stay
     * coherent, so the row survives with every personal field cleared and a non-routable
     * placeholder email. Anonymised accounts are never emailed again.
     */
    @Transactional
    public void deleteAccount(UUID userId) {
        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account"));

        requireNotSoleOrganisationAdmin(userId);

        user.setEmail("deleted-" + UUID.randomUUID() + "@deleted.invalid");
        user.setDisplayName("Deleted user");
        user.setTelephone(null);
        user.setStatus(AccountStatus.DISABLED);
        user.setEmailVerified(false);
        user.setAnonymisedAt(Instant.now(clock));
        // A random hash so the old password can never be used again.
        user.setPasswordHash("{noop-disabled}" + UUID.randomUUID());

        profileRepository.findById(userId).ifPresent(profile -> {
            profile.setHomeTown(null);
            profile.setPostcodeArea(null);
            profile.setLatitude(null);
            profile.setLongitude(null);
            profile.setBio(null);
            profile.setSkills(null);
            profile.setAccessibilityNotes(null);
            profile.setDiscoverable(false);
            profile.setShareContactWithVerified(false);
            profile.setParticipateInReputation(false);
            profile.getActivityTypes().clear();
            profile.getCauseTypes().clear();
        });

        log.info("Anonymised account {}", userId);
    }

    /**
     * The caller's profile, created on first use if it does not exist yet.
     *
     * <p>Every authenticated account holds the volunteer role and is offered the profile
     * screen, but not every account gets its profile row at creation time — the bootstrap
     * administrator and organisation users are both created outside {@code AuthService
     * .register}. Creating the row on demand means a valid session can never be answered
     * with "Profile not found", which is a 404 the caller can do nothing about.
     */
    /**
     * Refuses to close the account if it is the only administrator of an organisation.
     *
     * <p>Removing the last administrator through the members endpoint is already refused
     * with {@code member.last_admin}. Closing the account reaches the same end state by a
     * different door, and left unguarded it strands the organisation: its listings stay
     * public and bookable while nobody can accept a request, reply to a volunteer or take
     * the listings down.
     *
     * <p>This does delay a closure the caller is entitled to make, so the message says
     * exactly how to clear the blockage rather than simply refusing.
     */
    private void requireNotSoleOrganisationAdmin(UUID userId) {
        List<String> stranded = memberRepository.findByUserIdAndStatus(userId, MembershipStatus.ACTIVE)
                .stream()
                .filter(membership -> membership.getOrgRole() == OrganisationRole.ADMIN)
                .filter(membership -> memberRepository
                        .countByOrganisationIdAndOrgRoleAndStatusAndIdNot(
                                membership.getOrganisation().getId(), OrganisationRole.ADMIN,
                                MembershipStatus.ACTIVE, membership.getId()) == 0)
                .map(membership -> membership.getOrganisation().getName())
                .toList();

        if (!stranded.isEmpty()) {
            throw ApiException.conflict("account.last_admin",
                    "You are the only administrator of " + String.join(", ", stranded)
                            + ". Make somebody else an administrator first, or ask us to "
                            + "close the organisation, then close your account.");
        }
    }

    private VolunteerProfile requireProfile(UUID userId) {
        return profileRepository.findById(userId)
                .orElseGet(() -> {
                    AppUser user = userRepository.findById(userId)
                            .orElseThrow(() -> ApiException.notFound("Account"));
                    log.info("Creating the missing volunteer profile for account {}", userId);
                    VolunteerProfile profile = new VolunteerProfile();
                    profile.setUser(user);
                    return profileRepository.save(profile);
                });
    }

    /** As {@link #requireProfile}, and for the same reason. */
    private UserNotificationPreference requirePreferences(UUID userId) {
        return preferenceRepository.findById(userId)
                .orElseGet(() -> {
                    AppUser user = userRepository.findById(userId)
                            .orElseThrow(() -> ApiException.notFound("Account"));
                    log.info("Creating the missing notification preferences for account {}", userId);
                    UserNotificationPreference preference = new UserNotificationPreference();
                    preference.setUser(user);
                    return preferenceRepository.save(preference);
                });
    }

    private VolunteerProfileResponse toResponse(VolunteerProfile profile) {
        AppUser user = profile.getUser();
        return new VolunteerProfileResponse(
                user.getId(),
                user.getDisplayName(),
                user.getEmail(),
                user.getTelephone(),
                profile.getHomeTown(),
                profile.getPostcodeArea(),
                profile.getLatitude(),
                profile.getLongitude(),
                profile.getTravelRadiusKm(),
                profile.getBio(),
                profile.getSkills(),
                profile.getAccessibilityNotes(),
                profile.isDiscoverable(),
                profile.isShareContactWithVerified(),
                profile.isParticipateInReputation(),
                profile.getActivityTypes().stream().map(ReferenceDataService::toDto).toList(),
                profile.getCauseTypes().stream().map(ReferenceDataService::toDto).toList());
    }

    private NotificationPreferencesResponse toResponse(UserNotificationPreference preference) {
        return new NotificationPreferencesResponse(
                preference.isEmailEnabled(),
                preference.isEmailBookings(),
                preference.isEmailMessages(),
                preference.isEmailInvitations(),
                preference.isEmailSavedSearches(),
                preference.isEmailReminders(),
                preference.isEmailModeration(),
                preference.isEmailReviews());
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
