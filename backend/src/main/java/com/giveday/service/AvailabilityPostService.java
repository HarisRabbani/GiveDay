package com.giveday.service;

import com.giveday.admin.ModerationAudit;
import com.giveday.domain.ActivityType;
import com.giveday.domain.AppUser;
import com.giveday.domain.AvailabilityPost;
import com.giveday.domain.AvailabilityPostSkill;
import com.giveday.domain.AvailabilityPostStatus;
import com.giveday.domain.AvailabilityPostType;
import com.giveday.domain.CauseType;
import com.giveday.domain.ModerationActionType;
import com.giveday.domain.OrganisationStatus;
import com.giveday.dto.AvailabilityPostRequest;
import com.giveday.dto.AvailabilityPostResponse;
import com.giveday.dto.PageResponse;
import com.giveday.mapper.AvailabilityPostMapper;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.notification.NotificationType;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.AvailabilityPostRepository;
import com.giveday.repository.AvailabilityPostSkillRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.search.UkLocationGazetteer;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Creating, editing, submitting and moderating volunteer availability posts — the reverse
 * of {@link OpportunityService}: here a volunteer advertises when they are free, rather
 * than an organisation advertising a session.
 *
 * <p>Every non-approved post is owner-only: a caller who is neither the creator nor a
 * platform administrator is told the post does not exist rather than that it is forbidden,
 * so guessing an id cannot be used to confirm one exists.
 */
@Service
public class AvailabilityPostService {

    private static final ZoneId UK = ZoneId.of("Europe/London");
    private static final Set<AvailabilityPostStatus> SUBMITTABLE = Set.of(
            AvailabilityPostStatus.DRAFT, AvailabilityPostStatus.CHANGES_REQUESTED,
            AvailabilityPostStatus.REJECTED);

    private final AvailabilityPostRepository postRepository;
    private final AvailabilityPostSkillRepository skillRepository;
    private final AppUserRepository userRepository;
    private final OrganisationRepository organisationRepository;
    private final OrganisationAccess access;
    private final ReferenceDataService referenceData;
    private final UkLocationGazetteer gazetteer;
    private final AvailabilityPostMapper mapper;
    private final NotificationDispatcher notifications;
    private final ModerationAudit moderationAudit;
    private final Clock clock;

    public AvailabilityPostService(AvailabilityPostRepository postRepository,
                                   AvailabilityPostSkillRepository skillRepository,
                                   AppUserRepository userRepository,
                                   OrganisationRepository organisationRepository,
                                   OrganisationAccess access,
                                   ReferenceDataService referenceData,
                                   UkLocationGazetteer gazetteer,
                                   AvailabilityPostMapper mapper,
                                   NotificationDispatcher notifications,
                                   ModerationAudit moderationAudit,
                                   Clock clock) {
        this.postRepository = postRepository;
        this.skillRepository = skillRepository;
        this.userRepository = userRepository;
        this.organisationRepository = organisationRepository;
        this.access = access;
        this.referenceData = referenceData;
        this.gazetteer = gazetteer;
        this.mapper = mapper;
        this.notifications = notifications;
        this.moderationAudit = moderationAudit;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ create / update

    @Transactional
    public AvailabilityPostResponse create(UUID userId, AvailabilityPostRequest request) {
        AppUser creator = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account"));
        validate(request);

        AvailabilityPost post = new AvailabilityPost();
        post.setCreator(creator);
        post.setStatus(AvailabilityPostStatus.DRAFT);
        applyDetails(post, request);
        postRepository.save(post);
        replaceSkills(post, request.skills());

        return detailOf(post);
    }

    @Transactional
    public AvailabilityPostResponse update(UUID userId, UUID postId, AvailabilityPostRequest request) {
        AvailabilityPost post = require(postId);
        requireOwner(post, userId);

        if (post.getStatus() == AvailabilityPostStatus.ARCHIVED) {
            throw ApiException.conflict("availability_post.archived",
                    "This post is archived. Create a new one instead.");
        }
        validate(request);

        boolean wasApproved = post.getStatus() == AvailabilityPostStatus.APPROVED;
        applyDetails(post, request);
        replaceSkills(post, request.skills());

        if (wasApproved) {
            // The organisations who saw this listing were shown what it said at the time,
            // so any edit to a live post goes back through moderation.
            post.setStatus(AvailabilityPostStatus.PENDING_APPROVAL);
            post.setSubmittedAt(Instant.now(clock));
        }

        return detailOf(post);
    }

    // ------------------------------------------------------------------ lifecycle

    @Transactional
    public AvailabilityPostResponse submit(UUID userId, UUID postId) {
        AvailabilityPost post = require(postId);
        requireOwner(post, userId);

        if (!SUBMITTABLE.contains(post.getStatus())) {
            throw ApiException.conflict("availability_post.not_submittable",
                    "This post cannot be submitted from its current status");
        }
        post.setStatus(AvailabilityPostStatus.PENDING_APPROVAL);
        post.setSubmittedAt(Instant.now(clock));
        return detailOf(post);
    }

    @Transactional
    public AvailabilityPostResponse archive(UUID userId, UUID postId) {
        AvailabilityPost post = require(postId);
        requireOwner(post, userId);
        post.setStatus(AvailabilityPostStatus.ARCHIVED);
        return detailOf(post);
    }

    /**
     * Applies an administrator's moderation decision, following exactly the shape of
     * {@link OpportunityService#applyModerationDecision}.
     */
    @Transactional
    public void applyModerationDecision(UUID adminUserId, UUID postId,
                                        ModerationActionType action, String reason) {
        AvailabilityPost post = require(postId);
        AvailabilityPostStatus previous = post.getStatus();
        AvailabilityPostStatus next = switch (action) {
            case APPROVE, RESTORE -> AvailabilityPostStatus.APPROVED;
            case REJECT -> AvailabilityPostStatus.REJECTED;
            case REQUEST_CHANGES -> AvailabilityPostStatus.CHANGES_REQUESTED;
            case SUSPEND -> AvailabilityPostStatus.SUSPENDED;
            case ARCHIVE -> AvailabilityPostStatus.ARCHIVED;
            case GRANT_ROLE, REVOKE_ROLE -> throw ApiException.badRequest(
                    "moderation.unsupported_action",
                    "A role change is not an availability post moderation decision");
        };

        post.setStatus(next);
        post.setModerationReason(reason);
        if (next == AvailabilityPostStatus.APPROVED && post.getApprovedAt() == null) {
            post.setApprovedAt(Instant.now(clock));
        }

        moderationAudit.record(adminUserId, "AVAILABILITY_POST", postId, action,
                previous.name(), next.name(), reason);
        notifyCreator(post, action, reason);
    }

    // ------------------------------------------------------------------ scheduled expiry

    /** Moves an approved post whose expiry date has passed to {@code EXPIRED}. */
    @Scheduled(cron = "${giveday.availability.expiry-cron:0 10 2 * * *}")
    @Transactional
    public void expireOverduePosts() {
        List<AvailabilityPost> overdue = postRepository
                .findByStatusAndExpiresAtBefore(AvailabilityPostStatus.APPROVED, today());
        overdue.forEach(post -> post.setStatus(AvailabilityPostStatus.EXPIRED));
    }

    // ------------------------------------------------------------------ reads

    @Transactional(readOnly = true)
    public AvailabilityPostResponse get(UUID viewerId, UUID postId) {
        AvailabilityPost post = require(postId);
        if (isOwnerOrAdmin(post, viewerId)) {
            return detailOf(post);
        }
        // Anyone else may only see a post that is actually live, and only if they belong
        // to a verified organisation — otherwise it does not exist as far as they know.
        if (post.getStatus() != AvailabilityPostStatus.APPROVED
                || post.getExpiresAt().isBefore(today())
                || !isVerifiedOrganisationMember(viewerId)) {
            throw ApiException.notFound("Availability post");
        }
        return detailOf(post);
    }

    @Transactional(readOnly = true)
    public PageResponse<AvailabilityPostResponse> listMine(UUID userId, Pageable pageable) {
        Page<AvailabilityPost> page = postRepository.findByCreatorIdOrderByCreatedAtDesc(userId, pageable);
        Map<UUID, List<String>> skillsByPost = loadSkills(page.getContent());
        return PageResponse.of(page, post -> mapper.toResponse(post,
                skillsByPost.getOrDefault(post.getId(), List.of())));
    }

    // ------------------------------------------------------------------ internals

    private void validate(AvailabilityPostRequest request) {
        if (request.availableTo().isBefore(request.availableFrom())) {
            throw ApiException.unprocessable("availability_post.dates",
                    "The available-to date cannot be before the available-from date");
        }
        if (request.earliestStartTime() != null && request.latestFinishTime() != null
                && !request.latestFinishTime().isAfter(request.earliestStartTime())) {
            throw ApiException.unprocessable("availability_post.times",
                    "The latest finish time must be after the earliest start time");
        }
        if (request.volunteerCount() <= 0) {
            throw ApiException.unprocessable("availability_post.volunteer_count",
                    "The volunteer count must be at least 1");
        }
        if (request.postType() == AvailabilityPostType.TEAM && request.volunteerCount() <= 1) {
            throw ApiException.unprocessable("availability_post.team_size",
                    "A team post needs more than one volunteer");
        }
        if (request.travelRadiusKm() < 1 || request.travelRadiusKm() > 500) {
            throw ApiException.unprocessable("availability_post.travel_radius",
                    "The travel radius must be between 1 and 500 kilometres");
        }
        if (request.expiresAt().isBefore(today())) {
            throw ApiException.unprocessable("availability_post.expires_at",
                    "The expiry date cannot be in the past");
        }
        if (request.weekdays() == null || request.weekdays().isEmpty()) {
            throw ApiException.unprocessable("availability_post.weekdays",
                    "Choose at least one day of the week");
        }
        for (Integer day : request.weekdays()) {
            if (day == null || day < 1 || day > 7) {
                throw ApiException.unprocessable("availability_post.weekdays",
                        "Weekdays must be between 1 (Monday) and 7 (Sunday)");
            }
        }
    }

    private void applyDetails(AvailabilityPost post, AvailabilityPostRequest request) {
        post.setPostType(request.postType());
        post.setCompanyName(blankToNull(request.companyName()));
        post.setTeamName(blankToNull(request.teamName()));
        post.setVolunteerCount(request.volunteerCount());
        post.setLocationLabel(request.locationLabel().trim());
        post.setPostcodeArea(blankToNull(request.postcodeArea()));
        resolveCoordinates(post, request);
        post.setTravelRadiusKm(request.travelRadiusKm());
        post.setAvailableFrom(request.availableFrom());
        post.setAvailableTo(request.availableTo());
        post.setEarliestStartTime(request.earliestStartTime());
        post.setLatestFinishTime(request.latestFinishTime());
        post.setTransportNotes(blankToNull(request.transportNotes()));
        post.setBudgetPreference(request.budgetPreference());
        post.setEnvironmentPreference(request.environmentPreference());
        post.setPhysicalPreference(request.physicalPreference());
        post.setIntroduction(blankToNull(request.introduction()));
        post.setContactPreference(request.contactPreference());
        post.setExpiresAt(request.expiresAt());

        Set<ActivityType> activityTypes = referenceData.resolveActivityTypes(request.activityTypeIds());
        post.getActivityTypes().clear();
        post.getActivityTypes().addAll(activityTypes);

        Set<CauseType> causeTypes = (request.causeTypeIds() == null || request.causeTypeIds().isEmpty())
                ? Set.of() : referenceData.resolveCauseTypes(request.causeTypeIds());
        post.getCauseTypes().clear();
        post.getCauseTypes().addAll(causeTypes);

        post.getWeekdays().clear();
        post.getWeekdays().addAll(request.weekdays());
    }

    /**
     * Uses explicit coordinates when given; otherwise resolves an approximation from the
     * typed location or postcode area via the bundled gazetteer. Left null when neither
     * gives a match, so the post is still valid but simply will not surface in a
     * distance-based search.
     */
    private void resolveCoordinates(AvailabilityPost post, AvailabilityPostRequest request) {
        if (request.latitude() != null && request.longitude() != null) {
            post.setLatitude(request.latitude());
            post.setLongitude(request.longitude());
            return;
        }
        Optional<UkLocationGazetteer.Resolved> resolved = gazetteer.resolve(request.locationLabel());
        if (resolved.isEmpty() && request.postcodeArea() != null && !request.postcodeArea().isBlank()) {
            resolved = gazetteer.resolve(request.postcodeArea());
        }
        if (resolved.isPresent()) {
            post.setLatitude(BigDecimal.valueOf(resolved.get().latitude()));
            post.setLongitude(BigDecimal.valueOf(resolved.get().longitude()));
        } else {
            post.setLatitude(null);
            post.setLongitude(null);
        }
    }

    private void replaceSkills(AvailabilityPost post, List<String> requested) {
        skillRepository.deleteByAvailabilityPostId(post.getId());
        skillRepository.flush();
        if (requested == null) {
            return;
        }
        // The unique constraint is on (post, skill), so duplicates are dropped here rather
        // than allowed to fail the insert.
        Set<String> seen = new LinkedHashSet<>();
        for (String raw : requested) {
            if (raw == null) {
                continue;
            }
            String skill = raw.trim();
            if (skill.isEmpty() || !seen.add(skill.toLowerCase(Locale.ROOT))) {
                continue;
            }
            AvailabilityPostSkill entity = new AvailabilityPostSkill();
            entity.setAvailabilityPost(post);
            entity.setSkill(skill);
            skillRepository.save(entity);
        }
    }

    private AvailabilityPostResponse detailOf(AvailabilityPost post) {
        List<String> skills = skillRepository.findByAvailabilityPostId(post.getId()).stream()
                .map(AvailabilityPostSkill::getSkill).toList();
        return mapper.toResponse(post, skills);
    }

    private Map<UUID, List<String>> loadSkills(List<AvailabilityPost> posts) {
        if (posts.isEmpty()) {
            return Map.of();
        }
        List<UUID> ids = posts.stream().map(AvailabilityPost::getId).toList();
        return skillRepository.findByAvailabilityPostIdIn(ids).stream()
                .collect(Collectors.groupingBy(skill -> skill.getAvailabilityPost().getId(),
                        LinkedHashMap::new,
                        Collectors.mapping(AvailabilityPostSkill::getSkill, Collectors.toList())));
    }

    private boolean isOwnerOrAdmin(AvailabilityPost post, UUID userId) {
        return post.getCreator().getId().equals(userId);
    }

    private void requireOwner(AvailabilityPost post, UUID userId) {
        if (!post.getCreator().getId().equals(userId)) {
            throw ApiException.forbidden("This is not your availability post");
        }
    }

    /** True when the user is an active member of at least one verified organisation. */
    private boolean isVerifiedOrganisationMember(UUID userId) {
        return access.organisationIdsFor(userId).stream()
                .anyMatch(organisationId -> organisationRepository.findById(organisationId)
                        .map(organisation -> organisation.getStatus() == OrganisationStatus.VERIFIED)
                        .orElse(false));
    }

    private void notifyCreator(AvailabilityPost post, ModerationActionType action, String reason) {
        NotificationType type = switch (action) {
            case APPROVE -> NotificationType.AVAILABILITY_POST_APPROVED;
            case REJECT -> NotificationType.AVAILABILITY_POST_REJECTED;
            case REQUEST_CHANGES -> NotificationType.AVAILABILITY_POST_CHANGES_REQUESTED;
            default -> null;
        };
        if (type == null) {
            return;
        }
        String title = switch (action) {
            case APPROVE -> "Your availability post is live";
            case REJECT -> "Your availability post was not approved";
            case REQUEST_CHANGES -> "Changes requested on your availability post";
            default -> "";
        };
        String body = (reason == null || reason.isBlank()) ? "Your volunteering availability" : reason;

        notifications.dispatch(new NotificationDispatcher.Request(
                post.getCreator().getId(), type, title, body,
                "/my/availability/" + post.getId(), "AVAILABILITY_POST", post.getId()));
    }

    private AvailabilityPost require(UUID postId) {
        return postRepository.findDetailById(postId)
                .orElseThrow(() -> ApiException.notFound("Availability post"));
    }

    /** Stores an omitted optional field as null rather than an empty string. */
    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private LocalDate today() {
        return LocalDate.ofInstant(Instant.now(clock), UK);
    }
}
