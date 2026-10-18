package com.giveday.service;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.AvailabilityPost;
import com.giveday.domain.AvailabilityPostStatus;
import com.giveday.domain.Booking;
import com.giveday.domain.Invitation;
import com.giveday.domain.InvitationStatus;
import com.giveday.domain.MembershipStatus;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.dto.BookingRequest;
import com.giveday.dto.InvitationResponse;
import com.giveday.dto.InvitationSendRequest;
import com.giveday.dto.OpportunitySummaryDto;
import com.giveday.dto.PageResponse;
import com.giveday.dto.VolunteerSummaryDto;
import com.giveday.mapper.BookingMapper;
import com.giveday.mapper.OpportunityMapper;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.notification.NotificationType;
import com.giveday.repository.AvailabilityPostRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.InvitationRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Pageable;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Invitations: an organisation reaching out to a volunteer who published availability.
 *
 * <p>This is the closing step of the reverse marketplace. An invitation always creates an
 * internal conversation, so the volunteer has somewhere to reply without either side
 * exchanging contact details, and accepting one can turn straight into a booking request.
 */
@Service
public class InvitationService {

    private static final ZoneId UK = ZoneId.of("Europe/London");

    private final InvitationRepository invitationRepository;
    private final AvailabilityPostRepository postRepository;
    private final OpportunityRepository opportunityRepository;
    private final OpportunitySlotRepository slotRepository;
    private final OrganisationRepository organisationRepository;
    private final OrganisationMemberRepository memberRepository;
    private final BookingRepository bookingRepository;
    private final com.giveday.repository.ConversationRepository conversationRepository;
    private final OrganisationAccess access;
    private final OpportunityMapper opportunityMapper;
    private final BookingMapper bookingMapper;
    private final BookingService bookingService;
    private final NotificationDispatcher notifications;
    private final Optional<ConversationStarter> conversations;
    private final GiveDayProperties properties;
    private final Clock clock;

    public InvitationService(InvitationRepository invitationRepository,
                             AvailabilityPostRepository postRepository,
                             OpportunityRepository opportunityRepository,
                             OpportunitySlotRepository slotRepository,
                             OrganisationRepository organisationRepository,
                             OrganisationMemberRepository memberRepository,
                             BookingRepository bookingRepository,
                             com.giveday.repository.ConversationRepository conversationRepository,
                             OrganisationAccess access,
                             OpportunityMapper opportunityMapper,
                             BookingMapper bookingMapper,
                             BookingService bookingService,
                             NotificationDispatcher notifications,
                             Optional<ConversationStarter> conversations,
                             GiveDayProperties properties,
                             Clock clock) {
        this.invitationRepository = invitationRepository;
        this.postRepository = postRepository;
        this.opportunityRepository = opportunityRepository;
        this.slotRepository = slotRepository;
        this.organisationRepository = organisationRepository;
        this.memberRepository = memberRepository;
        this.bookingRepository = bookingRepository;
        this.conversationRepository = conversationRepository;
        this.access = access;
        this.opportunityMapper = opportunityMapper;
        this.bookingMapper = bookingMapper;
        this.bookingService = bookingService;
        this.notifications = notifications;
        this.conversations = conversations;
        this.properties = properties;
        this.clock = clock;
    }

    @Transactional
    public InvitationResponse send(UUID userId, InvitationSendRequest request) {
        // Only a verified organisation may approach volunteers.
        access.requireMember(userId, request.organisationId());
        access.requireVerified(request.organisationId());

        Organisation organisation = organisationRepository.findById(request.organisationId())
                .orElseThrow(() -> ApiException.notFound("Organisation"));

        Opportunity opportunity = opportunityRepository.findDetailById(request.opportunityId())
                .orElseThrow(() -> ApiException.notFound("Opportunity"));
        if (!opportunity.getOrganisation().getId().equals(organisation.getId())) {
            throw ApiException.forbidden("That opportunity does not belong to your organisation");
        }
        if (opportunity.getModerationStatus() != ModerationStatus.APPROVED) {
            throw ApiException.conflict("invitation.opportunity_not_approved",
                    "You can only invite volunteers to an approved opportunity");
        }

        AvailabilityPost post = postRepository.findDetailById(request.availabilityPostId())
                .orElseThrow(() -> ApiException.notFound("Availability post"));
        if (post.getStatus() != AvailabilityPostStatus.APPROVED) {
            throw ApiException.conflict("invitation.post_not_available",
                    "That availability post is not open to invitations");
        }
        if (post.getExpiresAt().isBefore(today())) {
            throw ApiException.conflict("invitation.post_expired",
                    "That availability post has expired");
        }

        // Inviting your own colleague through the marketplace makes no sense.
        if (memberRepository.findByOrganisationIdAndUserId(organisation.getId(),
                post.getCreator().getId()).isPresent()) {
            throw ApiException.conflict("invitation.own_member",
                    "That volunteer is already part of your organisation");
        }

        if (invitationRepository.existsByOrganisationIdAndOpportunityIdAndAvailabilityPostIdAndStatus(
                organisation.getId(), opportunity.getId(), post.getId(), InvitationStatus.PENDING)) {
            throw ApiException.conflict("invitation.duplicate",
                    "You already have a pending invitation to this volunteer for this opportunity");
        }

        OpportunitySlot slot = null;
        if (request.slotId() != null) {
            slot = slotRepository.findById(request.slotId())
                    .orElseThrow(() -> ApiException.notFound("Date"));
            if (!slot.getOpportunity().getId().equals(opportunity.getId())) {
                throw ApiException.badRequest("invitation.slot_mismatch",
                        "That date does not belong to this opportunity");
            }
        }

        Invitation invitation = new Invitation();
        invitation.setOrganisation(organisation);
        invitation.setOpportunity(opportunity);
        invitation.setSlot(slot);
        invitation.setAvailabilityPost(post);
        invitation.setInvitedBy(memberRepository.findByOrganisationIdAndUserId(
                        organisation.getId(), userId)
                .orElseThrow(() -> ApiException.forbidden("You are not a member of this organisation"))
                .getUser());
        invitation.setRecipient(post.getCreator());
        invitation.setMessage(blankToNull(request.message()));
        invitation.setStatus(InvitationStatus.PENDING);
        invitation.setExpiresAt(Instant.now(clock)
                .plus(properties.invitations().defaultTtlDays(), ChronoUnit.DAYS));
        invitationRepository.save(invitation);

        // The volunteer needs somewhere to reply without either side sharing contact details.
        conversations.ifPresent(starter -> {
            String opening = invitation.getMessage() == null
                    ? "We would like to invite you to " + opportunity.getTitle() + "."
                    : invitation.getMessage();
            UUID conversationId = starter.startOrFindInvitationConversation(invitation.getId(), opening);
            conversationRepository.findById(conversationId).ifPresent(invitation::setConversation);
        });

        notifications.dispatch(new NotificationDispatcher.Request(
                post.getCreator().getId(), NotificationType.INVITATION_RECEIVED,
                "You have been invited to volunteer",
                organisation.getName() + " invited you to " + opportunity.getTitle(),
                "/my/invitations", "INVITATION", invitation.getId()));

        return toResponse(invitation);
    }

    @Transactional
    public InvitationResponse accept(UUID userId, UUID invitationId) {
        Invitation invitation = requireRecipient(invitationId, userId);
        requirePending(invitation);

        invitation.setStatus(InvitationStatus.ACCEPTED);
        invitation.setRespondedAt(Instant.now(clock));

        // When the invitation named a date, accepting it turns into a real booking request
        // that the organisation still has to confirm, keeping capacity handling in one place.
        if (invitation.getSlot() != null) {
            int partySize = Math.max(1, invitation.getAvailabilityPost().getVolunteerCount());
            partySize = Math.min(partySize, invitation.getOpportunity().getMaxGroupSize());
            partySize = Math.max(partySize, invitation.getOpportunity().getMinGroupSize());

            var response = bookingService.request(userId, new BookingRequest(
                    invitation.getOpportunity().getId(),
                    invitation.getSlot().getId(),
                    partySize,
                    invitation.getAvailabilityPost().getCompanyName(),
                    invitation.getAvailabilityPost().getTeamName(),
                    "Accepted your invitation."));
            bookingRepository.findById(response.id()).ifPresent(invitation::setBooking);
        }

        notifyOrganisation(invitation, NotificationType.INVITATION_ACCEPTED,
                "An invitation was accepted",
                invitation.getRecipient().getDisplayName() + " accepted your invitation to "
                        + invitation.getOpportunity().getTitle());

        return toResponse(invitation);
    }

    @Transactional
    public InvitationResponse decline(UUID userId, UUID invitationId) {
        Invitation invitation = requireRecipient(invitationId, userId);
        requirePending(invitation);

        invitation.setStatus(InvitationStatus.DECLINED);
        invitation.setRespondedAt(Instant.now(clock));

        notifyOrganisation(invitation, NotificationType.INVITATION_DECLINED,
                "An invitation was declined",
                invitation.getRecipient().getDisplayName() + " declined your invitation to "
                        + invitation.getOpportunity().getTitle());

        return toResponse(invitation);
    }

    @Transactional
    public InvitationResponse withdraw(UUID userId, UUID invitationId) {
        Invitation invitation = require(invitationId);
        access.requireMember(userId, invitation.getOrganisation().getId());
        requirePending(invitation);

        invitation.setStatus(InvitationStatus.WITHDRAWN);
        invitation.setRespondedAt(Instant.now(clock));
        return toResponse(invitation);
    }

    @Transactional(readOnly = true)
    public InvitationResponse get(UUID userId, UUID invitationId) {
        Invitation invitation = require(invitationId);
        boolean isRecipient = invitation.getRecipient().getId().equals(userId);
        if (!isRecipient) {
            access.requireMember(userId, invitation.getOrganisation().getId());
        }
        return toResponse(invitation);
    }

    @Transactional(readOnly = true)
    public PageResponse<InvitationResponse> listForRecipient(UUID userId, InvitationStatus status,
                                                             Pageable pageable) {
        return PageResponse.of(invitationRepository.findForRecipient(userId, status, pageable),
                this::toResponse);
    }

    @Transactional(readOnly = true)
    public PageResponse<InvitationResponse> listForOrganisation(UUID userId, UUID organisationId,
                                                                InvitationStatus status,
                                                                Pageable pageable) {
        access.requireMember(userId, organisationId);
        return PageResponse.of(
                invitationRepository.findForOrganisation(organisationId, status, pageable),
                this::toResponse);
    }

    /** Expires invitations nobody answered, so they stop appearing as live. */
    @Scheduled(cron = "${giveday.invitations.expiry-cron}")
    @Transactional
    public void expireOverdueInvitations() {
        List<Invitation> overdue = invitationRepository
                .findByStatusAndExpiresAtBefore(InvitationStatus.PENDING, Instant.now(clock));

        overdue.forEach(invitation -> {
            invitation.setStatus(InvitationStatus.EXPIRED);

            // Both sides are left waiting on an answer that will now never come, so both are
            // told. Without this an organisation keeps a lapsed invitation in mind and a
            // volunteer never learns the offer closed.
            notifications.dispatch(new NotificationDispatcher.Request(
                    invitation.getRecipient().getId(), NotificationType.INVITATION_EXPIRED,
                    "An invitation has expired",
                    "The invitation from " + invitation.getOrganisation().getName() + " to "
                            + invitation.getOpportunity().getTitle() + " has expired.",
                    "/my/invitations", "INVITATION", invitation.getId()));

            notifyOrganisation(invitation, NotificationType.INVITATION_EXPIRED,
                    "An invitation expired",
                    "Your invitation to " + invitation.getRecipient().getDisplayName()
                            + " for " + invitation.getOpportunity().getTitle()
                            + " expired without an answer.");
        });
    }

    // ------------------------------------------------------------------ internals

    private Invitation requireRecipient(UUID invitationId, UUID userId) {
        Invitation invitation = require(invitationId);
        if (!invitation.getRecipient().getId().equals(userId)) {
            throw ApiException.forbidden("This invitation is not addressed to you");
        }
        return invitation;
    }

    private void requirePending(Invitation invitation) {
        if (invitation.getStatus() != InvitationStatus.PENDING) {
            throw ApiException.conflict("invitation.not_pending",
                    "This invitation has already been answered");
        }
        if (invitation.getExpiresAt().isBefore(Instant.now(clock))) {
            throw ApiException.conflict("invitation.expired", "This invitation has expired");
        }
    }

    private Invitation require(UUID invitationId) {
        return invitationRepository.findById(invitationId)
                .orElseThrow(() -> ApiException.notFound("Invitation"));
    }

    private void notifyOrganisation(Invitation invitation, NotificationType type,
                                    String title, String body) {
        memberRepository.findByOrganisationIdAndStatus(invitation.getOrganisation().getId(),
                        MembershipStatus.ACTIVE)
                .forEach(member -> notifications.dispatch(new NotificationDispatcher.Request(
                        member.getUser().getId(), type, title, body,
                        "/org/" + invitation.getOrganisation().getId() + "/invitations",
                        "INVITATION", invitation.getId())));
    }

    private InvitationResponse toResponse(Invitation invitation) {
        OpportunitySummaryDto opportunity =
                bookingMapper.toOpportunitySummary(invitation.getOpportunity());

        return new InvitationResponse(
                invitation.getId(),
                opportunityMapper.toOrganisationSummary(invitation.getOrganisation()),
                opportunity,
                invitation.getSlot() == null ? null : invitation.getSlot().getId(),
                invitation.getAvailabilityPost().getId(),
                new VolunteerSummaryDto(invitation.getInvitedBy().getId(),
                        invitation.getInvitedBy().getDisplayName()),
                new VolunteerSummaryDto(invitation.getRecipient().getId(),
                        invitation.getRecipient().getDisplayName()),
                invitation.getMessage(),
                invitation.getStatus(),
                invitation.getConversation() == null ? null : invitation.getConversation().getId(),
                invitation.getBooking() == null ? null : invitation.getBooking().getId(),
                invitation.getExpiresAt(),
                invitation.getRespondedAt(),
                invitation.getCreatedAt());
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private LocalDate today() {
        return LocalDate.ofInstant(Instant.now(clock), UK);
    }
}
