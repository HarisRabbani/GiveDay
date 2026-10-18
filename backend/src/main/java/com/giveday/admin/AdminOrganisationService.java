package com.giveday.admin;

import com.giveday.domain.MembershipStatus;
import com.giveday.domain.ModerationActionType;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.domain.OrganisationStatus;
import com.giveday.dto.AdminOrganisationResponse;
import com.giveday.dto.PageResponse;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.notification.NotificationType;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Organisation verification decisions and account-level moderation (suspend/restore).
 *
 * <p>There is no separate {@code OrganisationVerificationService} in this codebase, so the
 * transition itself lives here alongside the rest of the admin organisation workflow, in
 * the same style as {@code OpportunityService.applyModerationDecision}.
 */
@Service
public class AdminOrganisationService {

    /** Opportunity states that were publicly visible before a suspension, so restore knows what to revive. */
    private static final List<ModerationStatus> SUSPENDABLE_OPPORTUNITY_STATES = List.of(ModerationStatus.APPROVED);

    private final OrganisationRepository organisationRepository;
    private final OrganisationMemberRepository memberRepository;
    private final OpportunityRepository opportunityRepository;
    private final ModerationAudit moderationAudit;
    private final NotificationDispatcher notifications;
    private final Clock clock;

    public AdminOrganisationService(OrganisationRepository organisationRepository,
                                    OrganisationMemberRepository memberRepository,
                                    OpportunityRepository opportunityRepository,
                                    ModerationAudit moderationAudit,
                                    NotificationDispatcher notifications,
                                    Clock clock) {
        this.organisationRepository = organisationRepository;
        this.memberRepository = memberRepository;
        this.opportunityRepository = opportunityRepository;
        this.moderationAudit = moderationAudit;
        this.notifications = notifications;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public PageResponse<AdminOrganisationResponse> search(OrganisationStatus status, String q, Pageable pageable) {
        OrganisationStatus effective = status == null ? OrganisationStatus.PENDING_VERIFICATION : status;
        String trimmed = (q == null || q.isBlank()) ? null : q.trim();
        Page<Organisation> page = organisationRepository.searchByStatus(effective, trimmed, pageable);
        return PageResponse.of(page, this::toResponse);
    }

    @Transactional(readOnly = true)
    public AdminOrganisationResponse get(UUID organisationId) {
        return toResponse(require(organisationId));
    }

    @Transactional
    public AdminOrganisationResponse approve(UUID adminUserId, UUID organisationId, String reason) {
        return decide(adminUserId, organisationId, ModerationActionType.APPROVE, reason);
    }

    @Transactional
    public AdminOrganisationResponse reject(UUID adminUserId, UUID organisationId, String reason) {
        return decide(adminUserId, organisationId, ModerationActionType.REJECT, reason);
    }

    @Transactional
    public AdminOrganisationResponse requestChanges(UUID adminUserId, UUID organisationId, String reason) {
        return decide(adminUserId, organisationId, ModerationActionType.REQUEST_CHANGES, reason);
    }

    /** Suspending an organisation also removes its approved opportunities from public view. */
    @Transactional
    public AdminOrganisationResponse suspend(UUID adminUserId, UUID organisationId, String reason) {
        AdminOrganisationResponse response = decide(adminUserId, organisationId, ModerationActionType.SUSPEND, reason);
        cascadeToOpportunities(adminUserId, organisationId, ModerationActionType.SUSPEND,
                SUSPENDABLE_OPPORTUNITY_STATES, ModerationStatus.SUSPENDED, reason);
        return response;
    }

    /** Restoring an organisation returns the opportunities suspended alongside it to APPROVED. */
    @Transactional
    public AdminOrganisationResponse restore(UUID adminUserId, UUID organisationId, String reason) {
        AdminOrganisationResponse response = decide(adminUserId, organisationId, ModerationActionType.RESTORE, reason);
        cascadeToOpportunities(adminUserId, organisationId, ModerationActionType.RESTORE,
                List.of(ModerationStatus.SUSPENDED), ModerationStatus.APPROVED, reason);
        return response;
    }

    private AdminOrganisationResponse decide(UUID adminUserId, UUID organisationId,
                                             ModerationActionType action, String reason) {
        ModerationReasonPolicy.require(action, reason);
        Organisation organisation = require(organisationId);
        OrganisationStatus previous = organisation.getStatus();
        OrganisationStatus next = switch (action) {
            case APPROVE -> OrganisationStatus.VERIFIED;
            case REJECT -> OrganisationStatus.REJECTED;
            case REQUEST_CHANGES -> OrganisationStatus.CHANGES_REQUESTED;
            case SUSPEND -> OrganisationStatus.SUSPENDED;
            case RESTORE -> OrganisationStatus.VERIFIED;
            case ARCHIVE, GRANT_ROLE, REVOKE_ROLE -> throw ApiException.badRequest("moderation.unsupported_action",
                    "An organisation cannot be archived");
        };

        requireModeratable(action, previous);

        organisation.setStatus(next);
        organisation.setVerificationNotes(reason);
        Instant now = Instant.now(clock);
        if (next == OrganisationStatus.VERIFIED && organisation.getVerifiedAt() == null) {
            organisation.setVerifiedAt(now);
        }
        if (next == OrganisationStatus.REJECTED) {
            organisation.setRejectedAt(now);
        }

        moderationAudit.record(adminUserId, "ORGANISATION", organisationId, action,
                previous.name(), next.name(), reason);
        notifyOrganisationAdmins(organisation, action, reason);

        return toResponse(organisation);
    }

    /**
     * A verification decision only makes sense on an organisation that has asked to be
     * verified.
     *
     * <p>Verifying a DRAFT grants the verified badge - and the right to publish - to an
     * organisation that submitted no evidence at all, which makes the badge meaningless
     * and leaves an audit row pointing at a submission that never happened. Suspend and
     * restore stay unconstrained: they are corrective actions on live organisations.
     */
    private void requireModeratable(ModerationActionType action, OrganisationStatus current) {
        boolean review = action == ModerationActionType.APPROVE
                || action == ModerationActionType.REJECT
                || action == ModerationActionType.REQUEST_CHANGES;
        if (!review) {
            return;
        }
        if (current != OrganisationStatus.PENDING_VERIFICATION) {
            throw ApiException.conflict("organisation.not_pending_verification",
                    "Only an organisation that has submitted for verification can be "
                            + "approved, rejected or sent back for changes");
        }
    }

    private void cascadeToOpportunities(UUID adminUserId, UUID organisationId, ModerationActionType action,
                                        List<ModerationStatus> fromStatuses, ModerationStatus toStatus,
                                        String reason) {
        List<Opportunity> affected = opportunityRepository
                .findByOrganisationIdAndModerationStatusIn(organisationId, fromStatuses);
        for (Opportunity opportunity : affected) {
            ModerationStatus previous = opportunity.getModerationStatus();
            opportunity.setModerationStatus(toStatus);
            opportunity.setModerationReason(reason);
            if (toStatus == ModerationStatus.APPROVED) {
                opportunity.setLastAvailabilityConfirmedAt(Instant.now(clock));
            }
            moderationAudit.record(adminUserId, "OPPORTUNITY", opportunity.getId(), action,
                    previous.name(), toStatus.name(), reason);
        }
    }

    private void notifyOrganisationAdmins(Organisation organisation, ModerationActionType action, String reason) {
        NotificationType type = switch (action) {
            case APPROVE, RESTORE -> NotificationType.ORGANISATION_APPLICATION_APPROVED;
            case REJECT -> NotificationType.ORGANISATION_APPLICATION_REJECTED;
            case REQUEST_CHANGES -> NotificationType.ORGANISATION_CHANGES_REQUESTED;
            case SUSPEND -> NotificationType.ORGANISATION_SUSPENDED;
            case ARCHIVE, GRANT_ROLE, REVOKE_ROLE -> throw ApiException.badRequest("moderation.unsupported_action",
                    "An organisation cannot be archived");
        };
        String title = switch (action) {
            case APPROVE, RESTORE -> "Your organisation is verified";
            case REJECT -> "Your organisation was not verified";
            case REQUEST_CHANGES -> "Changes requested on your organisation";
            case SUSPEND -> "Your organisation has been suspended";
            case ARCHIVE, GRANT_ROLE, REVOKE_ROLE -> throw ApiException.badRequest("moderation.unsupported_action",
                    "An organisation cannot be archived");
        };
        String body = (reason == null || reason.isBlank()) ? organisation.getName()
                : organisation.getName() + " - " + reason;

        memberRepository.findByOrganisationIdAndStatus(organisation.getId(), MembershipStatus.ACTIVE).stream()
                .filter(member -> member.getOrgRole() == OrganisationRole.ADMIN)
                .forEach(member -> notifications.dispatch(new NotificationDispatcher.Request(
                        member.getUser().getId(), type, title, body,
                        "/organisations/" + organisation.getId(), "ORGANISATION", organisation.getId())));
    }

    private AdminOrganisationResponse toResponse(Organisation organisation) {
        long adminCount = memberRepository.countByOrganisationIdAndOrgRoleAndStatus(
                organisation.getId(), OrganisationRole.ADMIN, MembershipStatus.ACTIVE);
        return new AdminOrganisationResponse(
                organisation.getId(),
                organisation.getName(),
                organisation.getSlug(),
                organisation.getOrganisationType(),
                organisation.getCharityNumber(),
                organisation.getWebsite(),
                organisation.getDescription(),
                organisation.getPublicEmail(),
                organisation.getPublicTelephone(),
                organisation.getAddressLine1(),
                organisation.getAddressLine2(),
                organisation.getCity(),
                organisation.getPostcode(),
                organisation.getLatitude(),
                organisation.getLongitude(),
                organisation.getStatus(),
                organisation.getVerificationNotes(),
                organisation.getVerificationSubmittedAt(),
                organisation.getVerifiedAt(),
                organisation.getRejectedAt(),
                adminCount,
                organisation.getCreatedAt(),
                organisation.getUpdatedAt());
    }

    private Organisation require(UUID organisationId) {
        return organisationRepository.findById(organisationId)
                .orElseThrow(() -> ApiException.notFound("Organisation"));
    }
}
