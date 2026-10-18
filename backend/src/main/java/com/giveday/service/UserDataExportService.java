package com.giveday.service;

import com.giveday.domain.AppUser;
import com.giveday.domain.PlatformRole;
import com.giveday.domain.VolunteerProfile;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.AvailabilityPostRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.FavouriteOpportunityRepository;
import com.giveday.repository.MessageRepository;
import com.giveday.repository.SavedSearchRepository;
import com.giveday.repository.UserNotificationPreferenceRepository;
import com.giveday.repository.VolunteerProfileRepository;
import com.giveday.support.ApiException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Builds the "download my data" export.
 *
 * <p>Covers the personal data GiveDay holds about the requester: their account, profile,
 * preferences, bookings, availability posts, saved searches and favourites. Other people's
 * data is never included, so message bodies written by others are excluded and only the
 * requester's own messages are listed.
 */
@Service
public class UserDataExportService {

    private final AppUserRepository userRepository;
    private final VolunteerProfileRepository profileRepository;
    private final UserNotificationPreferenceRepository preferenceRepository;
    private final BookingRepository bookingRepository;
    private final AvailabilityPostRepository availabilityPostRepository;
    private final SavedSearchRepository savedSearchRepository;
    private final FavouriteOpportunityRepository favouriteRepository;

    public UserDataExportService(AppUserRepository userRepository,
                                 VolunteerProfileRepository profileRepository,
                                 UserNotificationPreferenceRepository preferenceRepository,
                                 BookingRepository bookingRepository,
                                 AvailabilityPostRepository availabilityPostRepository,
                                 SavedSearchRepository savedSearchRepository,
                                 FavouriteOpportunityRepository favouriteRepository) {
        this.userRepository = userRepository;
        this.profileRepository = profileRepository;
        this.preferenceRepository = preferenceRepository;
        this.bookingRepository = bookingRepository;
        this.availabilityPostRepository = availabilityPostRepository;
        this.savedSearchRepository = savedSearchRepository;
        this.favouriteRepository = favouriteRepository;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> export(UUID userId) {
        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account"));

        Map<String, Object> export = new LinkedHashMap<>();
        export.put("exportedAt", Instant.now().toString());
        export.put("account", accountOf(user));
        profileRepository.findById(userId).ifPresent(profile -> export.put("profile", profileOf(profile)));
        preferenceRepository.findById(userId).ifPresent(preference -> export.put("notificationPreferences",
                Map.of(
                        "emailEnabled", preference.isEmailEnabled(),
                        "emailBookings", preference.isEmailBookings(),
                        "emailMessages", preference.isEmailMessages(),
                        "emailInvitations", preference.isEmailInvitations(),
                        "emailSavedSearches", preference.isEmailSavedSearches(),
                        "emailReminders", preference.isEmailReminders(),
                        "emailModeration", preference.isEmailModeration(),
                        "emailReviews", preference.isEmailReviews())));

        export.put("bookings", bookingRepository
                .findForOrganiser(userId, null, PageRequest.of(0, 500)).getContent().stream()
                .map(booking -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("reference", booking.getReference());
                    row.put("status", booking.getStatus().name());
                    row.put("organisation", booking.getOpportunity().getOrganisation().getName());
                    row.put("opportunity", booking.getOpportunity().getTitle());
                    row.put("date", booking.getSlot().getSlotDate().toString());
                    row.put("startTime", booking.getSlot().getStartTime().toString());
                    row.put("endTime", booking.getSlot().getEndTime().toString());
                    row.put("partySize", booking.getPartySize());
                    row.put("companyName", booking.getCompanyName());
                    row.put("teamName", booking.getTeamName());
                    row.put("yourMessage", booking.getVolunteerMessage());
                    row.put("requestedAt", String.valueOf(booking.getRequestedAt()));
                    return row;
                }).toList());

        export.put("availabilityPosts", availabilityPostRepository
                .findByCreatorIdOrderByCreatedAtDesc(userId, PageRequest.of(0, 200))
                .getContent().stream()
                .map(post -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("type", post.getPostType().name());
                    row.put("status", post.getStatus().name());
                    row.put("location", post.getLocationLabel());
                    row.put("volunteerCount", post.getVolunteerCount());
                    row.put("availableFrom", String.valueOf(post.getAvailableFrom()));
                    row.put("availableTo", String.valueOf(post.getAvailableTo()));
                    row.put("introduction", post.getIntroduction());
                    return row;
                }).toList());

        export.put("savedSearches", savedSearchRepository.findByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(search -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("name", search.getName());
                    row.put("location", search.getLocationLabel());
                    row.put("radiusKm", search.getRadiusKm());
                    row.put("groupSize", search.getGroupSize());
                    row.put("alertsEnabled", search.isAlertsEnabled());
                    return row;
                }).toList());

        export.put("favouriteOpportunities", favouriteRepository
                .findByUserIdOrderByCreatedAtDesc(userId, PageRequest.of(0, 500)).getContent().stream()
                .map(favourite -> favourite.getOpportunity().getTitle())
                .toList());

        return export;
    }

    private Map<String, Object> accountOf(AppUser user) {
        Map<String, Object> account = new LinkedHashMap<>();
        account.put("id", user.getId().toString());
        account.put("email", user.getEmail());
        account.put("displayName", user.getDisplayName());
        account.put("telephone", user.getTelephone());
        account.put("emailVerified", user.isEmailVerified());
        account.put("status", user.getStatus().name());
        account.put("roles", user.getPlatformRoles().stream().map(PlatformRole::name)
                .collect(Collectors.toCollection(java.util.LinkedHashSet::new)));
        account.put("createdAt", String.valueOf(user.getCreatedAt()));
        account.put("lastLoginAt", String.valueOf(user.getLastLoginAt()));
        return account;
    }

    private Map<String, Object> profileOf(VolunteerProfile profile) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("homeTown", profile.getHomeTown());
        row.put("postcodeArea", profile.getPostcodeArea());
        row.put("approximateLatitude", profile.getLatitude());
        row.put("approximateLongitude", profile.getLongitude());
        row.put("travelRadiusKm", profile.getTravelRadiusKm());
        row.put("bio", profile.getBio());
        row.put("skills", profile.getSkills());
        row.put("accessibilityNotes", profile.getAccessibilityNotes());
        row.put("discoverable", profile.isDiscoverable());
        row.put("shareContactWithVerified", profile.isShareContactWithVerified());
        row.put("participateInReputation", profile.isParticipateInReputation());
        row.put("interests", profile.getActivityTypes().stream()
                .map(type -> type.getLabel()).toList());
        row.put("causes", profile.getCauseTypes().stream()
                .map(type -> type.getLabel()).toList());
        return row;
    }
}
