package com.giveday.service;

import com.giveday.admin.ModerationAudit;
import com.giveday.domain.ActivityType;
import com.giveday.domain.CauseType;
import com.giveday.domain.CostType;
import com.giveday.domain.EnvironmentType;
import com.giveday.domain.MembershipStatus;
import com.giveday.domain.ModerationActionType;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunityImage;
import com.giveday.domain.OpportunitySkill;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationStatus;
import com.giveday.dto.OpportunityDetailResponse;
import com.giveday.dto.OpportunityDetailsRequest;
import com.giveday.dto.OpportunitySaveResponse;
import com.giveday.dto.OpportunitySkillRequest;
import com.giveday.dto.OpportunitySlotResponse;
import com.giveday.dto.PageResponse;
import com.giveday.mapper.OpportunityMapper;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.notification.NotificationType;
import com.giveday.repository.FavouriteOpportunityRepository;
import com.giveday.repository.OpportunityImageRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySkillRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.security.CurrentUser;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Creating, editing, submitting and moderating opportunities.
 *
 * <p>Two rules here carry most of the product weight:
 * <ul>
 *   <li>Only a <b>verified</b> organisation can publish. An unverified or suspended
 *       organisation can draft, but not submit.</li>
 *   <li>A <b>material</b> edit to an already-approved opportunity sends it back for
 *       moderation, because the listing volunteers relied on has changed. Routine upkeep
 *       (parking notes, refreshments, slot management, reconfirmation) does not.</li>
 * </ul>
 */
@Service
public class OpportunityService {

    private static final ZoneId UK = ZoneId.of("Europe/London");

    /** How many upcoming slots the detail response carries inline. */
    private static final int DETAIL_SLOT_LIMIT = 20;

    private final OpportunityRepository opportunityRepository;
    private final OpportunitySkillRepository skillRepository;
    private final OpportunityImageRepository imageRepository;
    private final OpportunitySlotRepository slotRepository;
    private final OrganisationRepository organisationRepository;
    private final OrganisationMemberRepository memberRepository;
    private final FavouriteOpportunityRepository favouriteRepository;
    private final ReferenceDataService referenceData;
    private final OrganisationAccess access;
    private final OpportunityMapper mapper;
    private final NotificationDispatcher notifications;
    private final ModerationAudit moderationAudit;
    private final CurrentUser currentUser;
    private final Clock clock;

    public OpportunityService(OpportunityRepository opportunityRepository,
                              OpportunitySkillRepository skillRepository,
                              OpportunityImageRepository imageRepository,
                              OpportunitySlotRepository slotRepository,
                              OrganisationRepository organisationRepository,
                              OrganisationMemberRepository memberRepository,
                              FavouriteOpportunityRepository favouriteRepository,
                              ReferenceDataService referenceData,
                              OrganisationAccess access,
                              OpportunityMapper mapper,
                              NotificationDispatcher notifications,
                              ModerationAudit moderationAudit,
                              CurrentUser currentUser,
                              Clock clock) {
        this.opportunityRepository = opportunityRepository;
        this.skillRepository = skillRepository;
        this.imageRepository = imageRepository;
        this.slotRepository = slotRepository;
        this.organisationRepository = organisationRepository;
        this.memberRepository = memberRepository;
        this.favouriteRepository = favouriteRepository;
        this.referenceData = referenceData;
        this.access = access;
        this.mapper = mapper;
        this.notifications = notifications;
        this.moderationAudit = moderationAudit;
        this.currentUser = currentUser;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ create / update

    @Transactional
    public OpportunitySaveResponse create(UUID userId, UUID organisationId,
                                          OpportunityDetailsRequest request) {
        access.requireMember(userId, organisationId);
        Organisation organisation = organisationRepository.findById(organisationId)
                .orElseThrow(() -> ApiException.notFound("Organisation"));
        if (organisation.getStatus() == OrganisationStatus.SUSPENDED) {
            throw ApiException.conflict("organisation.suspended",
                    "This organisation is suspended and cannot create opportunities");
        }

        validate(request);

        Opportunity opportunity = new Opportunity();
        opportunity.setOrganisation(organisation);
        opportunity.setModerationStatus(ModerationStatus.DRAFT);
        applyDetails(opportunity, request);
        opportunityRepository.save(opportunity);
        replaceSkills(opportunity, request.skills());
        opportunity.setSearchText(buildSearchText(opportunity, request.skills()));

        return new OpportunitySaveResponse(detailOf(opportunity, true), false);
    }

    @Transactional
    public OpportunitySaveResponse update(UUID userId, UUID opportunityId,
                                          OpportunityDetailsRequest request) {
        Opportunity opportunity = require(opportunityId);
        access.requireMember(userId, opportunity.getOrganisation().getId());

        if (opportunity.getModerationStatus() == ModerationStatus.ARCHIVED) {
            throw ApiException.conflict("opportunity.archived",
                    "This opportunity is archived. Restore it before editing.");
        }
        validate(request);

        boolean wasApproved = opportunity.getModerationStatus() == ModerationStatus.APPROVED
                || opportunity.getModerationStatus() == ModerationStatus.NEEDS_RECONFIRMATION;
        boolean material = wasApproved && isMaterialChange(opportunity, request);

        applyDetails(opportunity, request);
        replaceSkills(opportunity, request.skills());
        opportunity.setSearchText(buildSearchText(opportunity, request.skills()));

        if (material) {
            // The listing volunteers were shown has changed in a way that affects their
            // decision, so it leaves public search until an administrator re-approves it.
            opportunity.setModerationStatus(ModerationStatus.PENDING_APPROVAL);
            opportunity.setSubmittedAt(Instant.now(clock));
        }

        return new OpportunitySaveResponse(detailOf(opportunity, true), material);
    }

    /**
     * Reports whether saving these values would send an approved opportunity back for
     * moderation, so the UI can warn before the edit is made.
     */
    @Transactional(readOnly = true)
    public boolean wouldReturnToModeration(UUID userId, UUID opportunityId,
                                           OpportunityDetailsRequest request) {
        Opportunity opportunity = require(opportunityId);
        access.requireMember(userId, opportunity.getOrganisation().getId());
        boolean approved = opportunity.getModerationStatus() == ModerationStatus.APPROVED
                || opportunity.getModerationStatus() == ModerationStatus.NEEDS_RECONFIRMATION;
        return approved && isMaterialChange(opportunity, request);
    }

    // ------------------------------------------------------------------ lifecycle

    @Transactional
    public OpportunityDetailResponse submit(UUID userId, UUID opportunityId) {
        Opportunity opportunity = require(opportunityId);
        access.requireMember(userId, opportunity.getOrganisation().getId());

        OrganisationStatus organisationStatus = opportunity.getOrganisation().getStatus();
        if (organisationStatus != OrganisationStatus.VERIFIED) {
            throw ApiException.conflict("organisation.not_verified",
                    "Your organisation must be verified before you can publish opportunities");
        }
        ModerationStatus status = opportunity.getModerationStatus();
        if (status != ModerationStatus.DRAFT && status != ModerationStatus.CHANGES_REQUESTED
                && status != ModerationStatus.REJECTED) {
            throw ApiException.conflict("opportunity.not_submittable",
                    "This opportunity cannot be submitted from its current status");
        }
        if (slotRepository.findUpcomingOpen(opportunityId, today()).isEmpty()) {
            throw ApiException.unprocessable("opportunity.no_slots",
                    "Add at least one future date before submitting for approval");
        }

        opportunity.setModerationStatus(ModerationStatus.PENDING_APPROVAL);
        opportunity.setSubmittedAt(Instant.now(clock));
        return detailOf(opportunity, true);
    }

    /** Resets the freshness clock, and revives an opportunity that had gone stale. */
    @Transactional
    public OpportunityDetailResponse confirmAvailability(UUID userId, UUID opportunityId) {
        Opportunity opportunity = require(opportunityId);
        access.requireMember(userId, opportunity.getOrganisation().getId());

        opportunity.setLastAvailabilityConfirmedAt(Instant.now(clock));
        if (opportunity.getModerationStatus() == ModerationStatus.NEEDS_RECONFIRMATION) {
            opportunity.setModerationStatus(ModerationStatus.APPROVED);
        }
        return detailOf(opportunity, true);
    }

    @Transactional
    public OpportunityDetailResponse archive(UUID userId, UUID opportunityId) {
        Opportunity opportunity = require(opportunityId);
        access.requireAdmin(userId, opportunity.getOrganisation().getId());
        opportunity.setModerationStatus(ModerationStatus.ARCHIVED);
        opportunity.setArchivedAt(Instant.now(clock));
        return detailOf(opportunity, true);
    }

    @Transactional
    public OpportunityDetailResponse restore(UUID userId, UUID opportunityId) {
        Opportunity opportunity = require(opportunityId);
        access.requireAdmin(userId, opportunity.getOrganisation().getId());
        if (opportunity.getModerationStatus() != ModerationStatus.ARCHIVED) {
            throw ApiException.conflict("opportunity.not_archived",
                    "Only an archived opportunity can be restored");
        }
        // Restoring returns it to draft; publishing again requires approval.
        opportunity.setModerationStatus(ModerationStatus.DRAFT);
        opportunity.setArchivedAt(null);
        return detailOf(opportunity, true);
    }

    /**
     * Applies an administrator's moderation decision. Called by the admin area, which owns
     * the queues; the transition itself lives here with the rest of the opportunity rules.
     */
    @Transactional
    public void applyModerationDecision(UUID adminUserId, UUID opportunityId,
                                        ModerationActionType action, String reason) {
        Opportunity opportunity = require(opportunityId);
        ModerationStatus previous = opportunity.getModerationStatus();
        ModerationStatus next = switch (action) {
            case APPROVE -> ModerationStatus.APPROVED;
            case REJECT -> ModerationStatus.REJECTED;
            case REQUEST_CHANGES -> ModerationStatus.CHANGES_REQUESTED;
            case SUSPEND -> ModerationStatus.SUSPENDED;
            case ARCHIVE -> ModerationStatus.ARCHIVED;
            case RESTORE -> ModerationStatus.APPROVED;
            case GRANT_ROLE, REVOKE_ROLE -> throw ApiException.badRequest(
                    "moderation.unsupported_action",
                    "A role change is not an opportunity moderation decision");
        };

        requireModeratable(action, previous);

        opportunity.setModerationStatus(next);
        opportunity.setModerationReason(reason);

        if (next == ModerationStatus.APPROVED) {
            if (opportunity.getPublishedAt() == null) {
                opportunity.setPublishedAt(Instant.now(clock));
            }
            // Approval is also a statement that the availability is current.
            opportunity.setLastAvailabilityConfirmedAt(Instant.now(clock));
        }
        if (next == ModerationStatus.ARCHIVED) {
            opportunity.setArchivedAt(Instant.now(clock));
        }

        moderationAudit.record(adminUserId, "OPPORTUNITY", opportunityId, action,
                previous.name(), next.name(), reason);
        notifyOrganisationAdmins(opportunity, action, reason);
    }

    /**
     * A review decision only makes sense on something actually submitted for review.
     *
     * <p>Without this, approving a DRAFT publishes an organisation's unfinished listing
     * without them ever asking for it, and the audit trail records a decision against a
     * submission that never happened. Suspend, archive and restore are deliberately not
     * constrained: those are corrective actions on listings that are already live.
     */
    private void requireModeratable(ModerationActionType action, ModerationStatus current) {
        boolean review = action == ModerationActionType.APPROVE
                || action == ModerationActionType.REJECT
                || action == ModerationActionType.REQUEST_CHANGES;
        if (!review) {
            return;
        }
        // NEEDS_RECONFIRMATION is included: a stale listing is waiting on the same decision.
        boolean awaitingReview = current == ModerationStatus.PENDING_APPROVAL
                || current == ModerationStatus.NEEDS_RECONFIRMATION;
        if (!awaitingReview) {
            throw ApiException.conflict("opportunity.not_pending_review",
                    "Only an opportunity submitted for review can be approved, rejected "
                            + "or sent back for changes");
        }
    }

    // ------------------------------------------------------------------ reads

    @Transactional(readOnly = true)
    public OpportunityDetailResponse get(UUID opportunityId) {
        Opportunity opportunity = opportunityRepository.findDetailById(opportunityId)
                .orElseThrow(() -> ApiException.notFound("Opportunity"));

        boolean privileged = isPrivileged(opportunity);
        if (!privileged && !isPubliclyVisible(opportunity)) {
            // Not "awaiting approval" — an outsider is simply told it does not exist.
            throw ApiException.notFound("Opportunity");
        }
        return detailOf(opportunity, privileged);
    }

    @Transactional(readOnly = true)
    public PageResponse<OpportunityDetailResponse> listForOrganisation(UUID userId, UUID organisationId,
                                                                       ModerationStatus status,
                                                                       Pageable pageable) {
        access.requireMember(userId, organisationId);
        Page<Opportunity> page = status == null
                ? opportunityRepository.findByOrganisationId(organisationId, pageable)
                : opportunityRepository.findByOrganisationIdAndModerationStatus(organisationId, status, pageable);
        return PageResponse.of(page, opportunity -> detailOf(opportunity, true));
    }

    // ------------------------------------------------------------------ internals

    private void validate(OpportunityDetailsRequest request) {
        if (request.maxGroupSize() < request.minGroupSize()) {
            throw ApiException.unprocessable("opportunity.group_size",
                    "The maximum group size cannot be smaller than the minimum");
        }

        boolean paid = request.costType() == CostType.PER_PERSON || request.costType() == CostType.PER_GROUP;
        if (paid && (request.costAmount() == null
                || request.costAmount().compareTo(BigDecimal.ZERO) <= 0)) {
            throw ApiException.unprocessable("opportunity.cost_amount",
                    "Give the amount for a per-person or per-group cost");
        }
        if (request.costType() == CostType.FREE && request.costAmount() != null
                && request.costAmount().compareTo(BigDecimal.ZERO) > 0) {
            throw ApiException.unprocessable("opportunity.cost_amount",
                    "A free opportunity cannot have a cost amount");
        }

        boolean remoteEnvironment = request.environment() == EnvironmentType.REMOTE;
        if (remoteEnvironment != request.remote()) {
            throw ApiException.unprocessable("opportunity.remote_mismatch",
                    "A remote opportunity must have its environment set to remote, and vice versa");
        }
        if (!request.remote() && (request.latitude() == null || request.longitude() == null)) {
            throw ApiException.unprocessable("opportunity.location_required",
                    "Give a location for an opportunity that happens in person");
        }
    }

    private void applyDetails(Opportunity opportunity, OpportunityDetailsRequest request) {
        opportunity.setTitle(request.title().trim());
        opportunity.setSummary(request.summary().trim());
        opportunity.setDescription(request.description());
        opportunity.setWhatYouWillDo(request.whatYouWillDo());
        opportunity.setImpactDescription(request.impactDescription());

        Set<ActivityType> activityTypes = referenceData.resolveActivityTypes(request.activityTypeIds());
        Set<CauseType> causeTypes = referenceData.resolveCauseTypes(request.causeTypeIds());
        opportunity.getActivityTypes().clear();
        opportunity.getActivityTypes().addAll(activityTypes);
        opportunity.getCauseTypes().clear();
        opportunity.getCauseTypes().addAll(causeTypes);

        opportunity.setCorporateFriendly(request.corporateFriendly());
        opportunity.setScheduleType(request.scheduleType());
        opportunity.setEnvironment(request.environment());
        opportunity.setPhysicalLevel(referenceData.resolvePhysicalLevel(request.physicalLevelCode()));

        opportunity.setMinimumAge(request.minimumAge());
        opportunity.setUnder18WithAdult(request.under18WithAdult());
        opportunity.setDbsRequired(request.dbsRequired());
        opportunity.setTrainingRequired(request.trainingRequired());
        opportunity.setTrainingDetails(request.trainingDetails());
        opportunity.setEquipmentProvided(request.equipmentProvided());
        opportunity.setWhatToBring(request.whatToBring());
        opportunity.setWhatWeProvide(request.whatWeProvide());
        opportunity.setRefreshmentsInfo(request.refreshmentsInfo());
        opportunity.setToiletsInfo(request.toiletsInfo());

        opportunity.setAccessibilityInfo(request.accessibilityInfo());
        opportunity.setWheelchairAccessible(request.wheelchairAccessible());
        opportunity.setParkingInfo(request.parkingInfo());
        opportunity.setParkingAvailable(request.parkingAvailable());
        opportunity.setPublicTransportInfo(request.publicTransportInfo());
        opportunity.setPublicTransportNearby(request.publicTransportNearby());
        opportunity.setWeatherDependent(request.weatherDependent());

        opportunity.setExpensesInfo(request.expensesInfo());
        opportunity.setExpensesCovered(request.expensesCovered());
        opportunity.setCostType(request.costType());
        opportunity.setCostAmount(request.costType() == CostType.FREE ? null : request.costAmount());
        opportunity.setCostDescription(request.costDescription());

        opportunity.setMinGroupSize(request.minGroupSize());
        opportunity.setMaxGroupSize(request.maxGroupSize());
        opportunity.setMinNoticeDays(request.minNoticeDays());
        opportunity.setContactViaPlatform(request.contactViaPlatform());

        opportunity.setVenueName(request.venueName());
        opportunity.setAddressLine1(request.addressLine1());
        opportunity.setAddressLine2(request.addressLine2());
        opportunity.setCity(request.city());
        opportunity.setPostcode(request.postcode());
        opportunity.setLatitude(request.latitude());
        opportunity.setLongitude(request.longitude());
        opportunity.setRemote(request.remote());
    }

    /**
     * The fields a volunteer would base a decision on. Changing any of them on an approved
     * listing sends it back for moderation.
     */
    private boolean isMaterialChange(Opportunity current, OpportunityDetailsRequest request) {
        return !Objects.equals(current.getTitle(), request.title().trim())
                || !Objects.equals(current.getSummary(), request.summary().trim())
                || !Objects.equals(current.getDescription(), request.description())
                || !Objects.equals(current.getWhatYouWillDo(), request.whatYouWillDo())
                || !Objects.equals(current.getVenueName(), request.venueName())
                || !Objects.equals(current.getAddressLine1(), request.addressLine1())
                || !Objects.equals(current.getCity(), request.city())
                || !Objects.equals(current.getPostcode(), request.postcode())
                || compare(current.getLatitude(), request.latitude())
                || compare(current.getLongitude(), request.longitude())
                || current.isRemote() != request.remote()
                || current.getCostType() != request.costType()
                || compare(current.getCostAmount(), request.costAmount())
                || current.getMinimumAge() != request.minimumAge()
                || current.isDbsRequired() != request.dbsRequired()
                || current.isTrainingRequired() != request.trainingRequired()
                || current.getMinGroupSize() != request.minGroupSize()
                || current.getMaxGroupSize() != request.maxGroupSize()
                || current.getEnvironment() != request.environment()
                || !Objects.equals(current.getPhysicalLevel().getCode(), request.physicalLevelCode())
                || current.isWheelchairAccessible() != request.wheelchairAccessible();
    }

    /** BigDecimal equality has to ignore scale, so 5 and 5.00 are the same amount. */
    private boolean compare(BigDecimal current, BigDecimal incoming) {
        if (current == null && incoming == null) {
            return false;
        }
        if (current == null || incoming == null) {
            return true;
        }
        return current.compareTo(incoming) != 0;
    }

    private void replaceSkills(Opportunity opportunity, List<OpportunitySkillRequest> requested) {
        skillRepository.deleteByOpportunityId(opportunity.getId());
        skillRepository.flush();
        if (requested == null) {
            return;
        }
        // The unique constraint is on (opportunity, skill), so duplicates are dropped here
        // rather than allowed to fail the insert.
        Set<String> seen = new java.util.LinkedHashSet<>();
        for (OpportunitySkillRequest request : requested) {
            String skill = request.skill().trim();
            if (skill.isEmpty() || !seen.add(skill.toLowerCase(java.util.Locale.ROOT))) {
                continue;
            }
            OpportunitySkill entity = new OpportunitySkill();
            entity.setOpportunity(opportunity);
            entity.setSkill(skill);
            entity.setRequired(request.required());
            skillRepository.save(entity);
        }
    }

    /**
     * The document backing the full-text index. Concatenating the title, summary,
     * description, organisation name and the activity/cause labels means one tsvector
     * covers the free-text search described in the product specification.
     */
    private String buildSearchText(Opportunity opportunity, List<OpportunitySkillRequest> skills) {
        StringBuilder text = new StringBuilder();
        append(text, opportunity.getTitle());
        append(text, opportunity.getSummary());
        append(text, opportunity.getDescription());
        append(text, opportunity.getWhatYouWillDo());
        append(text, opportunity.getImpactDescription());
        append(text, opportunity.getOrganisation().getName());
        append(text, opportunity.getCity());
        append(text, opportunity.getVenueName());
        opportunity.getActivityTypes().forEach(type -> append(text, type.getLabel()));
        opportunity.getCauseTypes().forEach(type -> append(text, type.getLabel()));
        if (skills != null) {
            skills.forEach(skill -> append(text, skill.skill()));
        }
        return text.toString().trim();
    }

    private void append(StringBuilder target, String value) {
        if (value != null && !value.isBlank()) {
            target.append(value).append(' ');
        }
    }

    private OpportunityDetailResponse detailOf(Opportunity opportunity, boolean privileged) {
        List<OpportunitySkill> skills = skillRepository.findByOpportunityId(opportunity.getId());
        List<OpportunityImage> images = imageRepository
                .findByOpportunityIdOrderBySortOrderAsc(opportunity.getId());

        List<OpportunitySlot> upcoming = slotRepository.findUpcomingOpen(opportunity.getId(), today());
        int upcomingCount = upcoming.size();
        List<OpportunitySlot> shown = upcoming.stream().limit(DETAIL_SLOT_LIMIT).toList();

        List<OpportunitySlotResponse> slotResponses = toSlotResponses(shown);

        boolean favourited = currentUser.findId()
                .map(userId -> favouriteRepository.existsByUserIdAndOpportunityId(userId, opportunity.getId()))
                .orElse(false);

        return mapper.toDetail(opportunity, skills, images, slotResponses, upcomingCount,
                favourited, privileged);
    }

    /** Batches the booked-capacity lookup so a slot list does not issue a query per slot. */
    private List<OpportunitySlotResponse> toSlotResponses(List<OpportunitySlot> slots) {
        if (slots.isEmpty()) {
            return List.of();
        }
        List<UUID> slotIds = slots.stream().map(OpportunitySlot::getId).toList();
        java.util.Map<UUID, Integer> booked = slotRepository.findBookedCapacityBySlotIds(slotIds).stream()
                .collect(Collectors.toMap(row -> (UUID) row[0], row -> ((Number) row[1]).intValue()));

        LocalDate today = today();
        return slots.stream()
                .map(slot -> mapper.toSlotResponse(slot, booked.getOrDefault(slot.getId(), 0), today))
                .toList();
    }

    private boolean isPubliclyVisible(Opportunity opportunity) {
        return opportunity.getModerationStatus() == ModerationStatus.APPROVED
                && opportunity.getOrganisation().getStatus() == OrganisationStatus.VERIFIED;
    }

    private boolean isPrivileged(Opportunity opportunity) {
        UUID viewer = currentUser.findId().orElse(null);
        if (viewer == null) {
            return false;
        }
        return currentUser.isPlatformAdmin()
                || access.isMember(viewer, opportunity.getOrganisation().getId());
    }

    private void notifyOrganisationAdmins(Opportunity opportunity, ModerationActionType action, String reason) {
        NotificationType type = switch (action) {
            case APPROVE, RESTORE -> NotificationType.OPPORTUNITY_APPROVED;
            case REJECT -> NotificationType.OPPORTUNITY_REJECTED;
            case REQUEST_CHANGES -> NotificationType.OPPORTUNITY_CHANGES_REQUESTED;
            case SUSPEND, ARCHIVE -> NotificationType.OPPORTUNITY_SUSPENDED;
            case GRANT_ROLE, REVOKE_ROLE -> throw ApiException.badRequest(
                    "moderation.unsupported_action",
                    "A role change is not an opportunity moderation decision");
        };
        String title = switch (action) {
            case APPROVE, RESTORE -> "Your opportunity is live";
            case REJECT -> "Your opportunity was not approved";
            case REQUEST_CHANGES -> "Changes requested on your opportunity";
            case SUSPEND -> "Your opportunity has been suspended";
            case ARCHIVE -> "Your opportunity has been archived";
            case GRANT_ROLE, REVOKE_ROLE -> throw ApiException.badRequest(
                    "moderation.unsupported_action",
                    "A role change is not an opportunity moderation decision");
        };
        String body = (reason == null || reason.isBlank())
                ? opportunity.getTitle()
                : opportunity.getTitle() + " - " + reason;

        memberRepository.findByOrganisationIdAndStatus(opportunity.getOrganisation().getId(),
                        MembershipStatus.ACTIVE)
                .forEach(member -> notifications.dispatch(new NotificationDispatcher.Request(
                        member.getUser().getId(), type, title, body,
                        "/opportunities/" + opportunity.getId(), "OPPORTUNITY", opportunity.getId())));
    }

    private Opportunity require(UUID opportunityId) {
        return opportunityRepository.findDetailById(opportunityId)
                .orElseThrow(() -> ApiException.notFound("Opportunity"));
    }

    private LocalDate today() {
        return LocalDate.ofInstant(Instant.now(clock), UK);
    }
}
