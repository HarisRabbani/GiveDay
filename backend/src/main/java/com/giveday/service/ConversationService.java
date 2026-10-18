package com.giveday.service;

import com.giveday.domain.AppUser;
import com.giveday.domain.Booking;
import com.giveday.domain.Conversation;
import com.giveday.domain.ConversationParticipant;
import com.giveday.domain.Invitation;
import com.giveday.domain.MembershipStatus;
import com.giveday.domain.Message;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OrganisationMember;
import com.giveday.domain.Organisation;
import com.giveday.dto.ConversationDetailResponse;
import com.giveday.dto.ConversationSummaryResponse;
import com.giveday.dto.PageResponse;
import com.giveday.dto.ParticipantSummaryDto;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.ConversationParticipantRepository;
import com.giveday.repository.ConversationRepository;
import com.giveday.repository.InvitationRepository;
import com.giveday.repository.MessageRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Creates and reads internal conversations: the booking and invitation conversations
 * started by other services through {@link ConversationStarter}, plus the conversation a
 * volunteer starts directly with an organisation about an opportunity.
 *
 * <p>Every read here is scoped to the caller's own participation. There is no lookup path
 * that returns a conversation, its messages or its participants to someone who is not one
 * of them.
 */
@Service
public class ConversationService implements ConversationStarter {

    private static final int PREVIEW_LENGTH = 140;

    private final ConversationRepository conversationRepository;
    private final ConversationParticipantRepository participantRepository;
    private final MessageRepository messageRepository;
    private final BookingRepository bookingRepository;
    private final InvitationRepository invitationRepository;
    private final OpportunityRepository opportunityRepository;
    private final OrganisationMemberRepository memberRepository;
    private final AppUserRepository userRepository;
    private final MessageService messageService;

    public ConversationService(ConversationRepository conversationRepository,
                               ConversationParticipantRepository participantRepository,
                               MessageRepository messageRepository,
                               BookingRepository bookingRepository,
                               InvitationRepository invitationRepository,
                               OpportunityRepository opportunityRepository,
                               OrganisationMemberRepository memberRepository,
                               AppUserRepository userRepository,
                               MessageService messageService) {
        this.conversationRepository = conversationRepository;
        this.participantRepository = participantRepository;
        this.messageRepository = messageRepository;
        this.bookingRepository = bookingRepository;
        this.invitationRepository = invitationRepository;
        this.opportunityRepository = opportunityRepository;
        this.memberRepository = memberRepository;
        this.userRepository = userRepository;
        this.messageService = messageService;
    }

    // ------------------------------------------------------------------ ConversationStarter

    @Override
    @Transactional
    public UUID startOrFindBookingConversation(UUID bookingId) {
        Optional<Conversation> existing = conversationRepository.findByBookingId(bookingId);
        if (existing.isPresent()) {
            return existing.get().getId();
        }

        Booking booking = bookingRepository.findById(bookingId)
                .orElseThrow(() -> ApiException.notFound("Booking"));
        Opportunity opportunity = booking.getOpportunity();
        Organisation organisation = opportunity.getOrganisation();

        Conversation conversation = new Conversation();
        conversation.setOrganisation(organisation);
        conversation.setOpportunity(opportunity);
        conversation.setBooking(booking);
        conversation.setSubject(opportunity.getTitle());
        conversationRepository.save(conversation);

        addParticipant(conversation, booking.getOrganiser(), null);
        addOrganisationMembers(conversation, organisation);

        return conversation.getId();
    }

    @Override
    @Transactional
    public UUID startOrFindInvitationConversation(UUID invitationId, String firstMessageBody) {
        Invitation invitation = invitationRepository.findById(invitationId)
                .orElseThrow(() -> ApiException.notFound("Invitation"));
        if (invitation.getConversation() != null) {
            return invitation.getConversation().getId();
        }

        Organisation organisation = invitation.getOrganisation();

        Conversation conversation = new Conversation();
        conversation.setOrganisation(organisation);
        conversation.setOpportunity(invitation.getOpportunity());
        conversation.setAvailabilityPost(invitation.getAvailabilityPost());
        conversation.setSubject(invitation.getOpportunity().getTitle());
        conversationRepository.save(conversation);

        addParticipant(conversation, invitation.getRecipient(), null);
        addOrganisationMembers(conversation, organisation);

        invitation.setConversation(conversation);

        messageService.postSystemMessage(conversation.getId(), invitation.getInvitedBy().getId(), firstMessageBody);

        return conversation.getId();
    }

    // ------------------------------------------------------------------ volunteer-initiated

    /**
     * A volunteer contacting an organisation about an opportunity before booking, only
     * available when the opportunity accepts contact through the platform. Idempotent per
     * volunteer/opportunity pair.
     */
    @Transactional
    public UUID startOpportunityConversation(UUID userId, UUID opportunityId, String firstMessageBody) {
        Optional<Conversation> existing = conversationRepository
                .findOpportunityConversation(opportunityId, userId);
        if (existing.isPresent()) {
            return existing.get().getId();
        }

        Opportunity opportunity = opportunityRepository.findDetailById(opportunityId)
                .orElseThrow(() -> ApiException.notFound("Opportunity"));
        if (!opportunity.isContactViaPlatform()) {
            throw ApiException.conflict("conversation.contact_disabled",
                    "This organisation does not accept messages before booking");
        }
        AppUser volunteer = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account"));
        Organisation organisation = opportunity.getOrganisation();

        Conversation conversation = new Conversation();
        conversation.setOrganisation(organisation);
        conversation.setOpportunity(opportunity);
        conversation.setSubject(opportunity.getTitle());
        conversationRepository.save(conversation);

        addParticipant(conversation, volunteer, null);
        addOrganisationMembers(conversation, organisation);

        messageService.postSystemMessage(conversation.getId(), userId, firstMessageBody);

        return conversation.getId();
    }

    // ------------------------------------------------------------------ reads

    @Transactional(readOnly = true)
    public PageResponse<ConversationSummaryResponse> list(UUID userId, Pageable pageable) {
        Page<Conversation> page = conversationRepository.findForParticipant(userId, pageable);
        List<Conversation> conversations = page.getContent();
        List<UUID> conversationIds = conversations.stream().map(Conversation::getId).toList();

        Map<UUID, List<ConversationParticipant>> participantsByConversation =
                groupParticipants(conversationIds);
        Map<UUID, Message> lastMessageByConversation = latestMessageByConversation(conversationIds);

        List<ConversationSummaryResponse> items = conversations.stream()
                .map(conversation -> toSummary(conversation, userId,
                        participantsByConversation.getOrDefault(conversation.getId(), List.of()),
                        lastMessageByConversation.get(conversation.getId())))
                .toList();

        return new PageResponse<>(items, page.getNumber(), page.getSize(), page.getTotalElements(),
                page.getTotalPages());
    }

    @Transactional(readOnly = true)
    public ConversationDetailResponse get(UUID userId, UUID conversationId) {
        Conversation conversation = require(conversationId);
        requireParticipant(conversationId, userId);

        List<ParticipantSummaryDto> participants = participantRepository.findByConversationId(conversationId)
                .stream()
                .map(this::toParticipantSummary)
                .toList();

        return new ConversationDetailResponse(conversation.getId(), conversation.getSubject(),
                contextType(conversation), contextId(conversation), participants, conversation.getCreatedAt());
    }

    // ------------------------------------------------------------------ internals

    private void addOrganisationMembers(Conversation conversation, Organisation organisation) {
        for (OrganisationMember member : memberRepository
                .findByOrganisationIdAndStatus(organisation.getId(), MembershipStatus.ACTIVE)) {
            addParticipant(conversation, member.getUser(), organisation);
        }
    }

    private void addParticipant(Conversation conversation, AppUser user, Organisation organisation) {
        if (participantRepository.existsByConversationIdAndUserId(conversation.getId(), user.getId())) {
            return;
        }
        ConversationParticipant participant = new ConversationParticipant();
        participant.setConversation(conversation);
        participant.setUser(user);
        participant.setOrganisation(organisation);
        participantRepository.save(participant);
    }

    private Map<UUID, List<ConversationParticipant>> groupParticipants(Collection<UUID> conversationIds) {
        if (conversationIds.isEmpty()) {
            return Map.of();
        }
        return participantRepository.findByConversationIdIn(conversationIds).stream()
                .collect(Collectors.groupingBy(participant -> participant.getConversation().getId()));
    }

    /** One most-recent message per conversation, picked from a single query. */
    private Map<UUID, Message> latestMessageByConversation(Collection<UUID> conversationIds) {
        if (conversationIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, Message> latest = new HashMap<>();
        for (Message message : messageRepository.findRecentForConversations(conversationIds)) {
            latest.putIfAbsent(message.getConversation().getId(), message);
        }
        return latest;
    }

    private ConversationSummaryResponse toSummary(Conversation conversation, UUID viewerId,
                                                  List<ConversationParticipant> participants,
                                                  Message lastMessage) {
        ConversationParticipant self = participants.stream()
                .filter(participant -> participant.getUser().getId().equals(viewerId))
                .findFirst()
                .orElse(null);
        List<ParticipantSummaryDto> others = participants.stream()
                .filter(participant -> !participant.getUser().getId().equals(viewerId))
                .map(this::toParticipantSummary)
                .toList();
        long unread = messageService.unreadCount(viewerId, conversation.getId());

        return new ConversationSummaryResponse(
                conversation.getId(),
                conversation.getSubject(),
                contextType(conversation),
                contextId(conversation),
                others,
                lastMessage == null ? null : preview(lastMessage.getBody()),
                conversation.getLastMessageAt(),
                unread);
    }

    private ParticipantSummaryDto toParticipantSummary(ConversationParticipant participant) {
        return new ParticipantSummaryDto(
                participant.getUser().getId(),
                participant.getUser().getDisplayName(),
                participant.getOrganisation() == null ? null : participant.getOrganisation().getName());
    }

    private String preview(String body) {
        String singleLine = body.replace('\n', ' ').replace('\t', ' ');
        return singleLine.length() <= PREVIEW_LENGTH
                ? singleLine
                : singleLine.substring(0, PREVIEW_LENGTH) + "…";
    }

    private String contextType(Conversation conversation) {
        if (conversation.getBooking() != null) {
            return "BOOKING";
        }
        if (conversation.getAvailabilityPost() != null) {
            return "INVITATION";
        }
        if (conversation.getOpportunity() != null) {
            return "OPPORTUNITY";
        }
        return "ORGANISATION";
    }

    private UUID contextId(Conversation conversation) {
        if (conversation.getBooking() != null) {
            return conversation.getBooking().getId();
        }
        if (conversation.getAvailabilityPost() != null) {
            return conversation.getAvailabilityPost().getId();
        }
        if (conversation.getOpportunity() != null) {
            return conversation.getOpportunity().getId();
        }
        return conversation.getOrganisation() == null ? null : conversation.getOrganisation().getId();
    }

    private Conversation require(UUID conversationId) {
        return conversationRepository.findById(conversationId)
                .orElseThrow(() -> ApiException.notFound("Conversation"));
    }

    /** Throws 403 unless the caller is one of the conversation's participants. */
    private void requireParticipant(UUID conversationId, UUID userId) {
        if (!participantRepository.existsByConversationIdAndUserId(conversationId, userId)) {
            throw ApiException.forbidden("You are not part of this conversation");
        }
    }
}
