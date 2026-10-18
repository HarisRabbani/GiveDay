package com.giveday.service;

import com.giveday.domain.AppUser;
import com.giveday.domain.Conversation;
import com.giveday.domain.ConversationParticipant;
import com.giveday.domain.Message;
import com.giveday.dto.MessageResponse;
import com.giveday.dto.PageResponse;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.notification.NotificationType;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.ConversationParticipantRepository;
import com.giveday.repository.ConversationRepository;
import com.giveday.repository.MessageRepository;
import com.giveday.repository.UserBlockRepository;
import com.giveday.security.RateLimiter;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Posting and reading messages within a conversation.
 *
 * <p>Every message is stored and returned as plain text: the body is never parsed or
 * rendered as HTML, and control characters other than newline and tab are rejected on the
 * way in so nothing unexpected ends up in the database.
 */
@Service
public class MessageService {

    private static final int MAX_BODY_LENGTH = 4000;
    /** Everything in C0 except tab (0x09) and line feed (0x0A), plus DEL. */
    private static final Pattern DISALLOWED_CONTROL_CHARS = Pattern.compile("[\\x00-\\x08\\x0B-\\x1F\\x7F]");

    private final MessageRepository messageRepository;
    private final ConversationRepository conversationRepository;
    private final ConversationParticipantRepository participantRepository;
    private final UserBlockRepository blockRepository;
    private final AppUserRepository userRepository;
    private final NotificationDispatcher notifications;
    private final RateLimiter rateLimiter;
    private final Clock clock;

    public MessageService(MessageRepository messageRepository,
                          ConversationRepository conversationRepository,
                          ConversationParticipantRepository participantRepository,
                          UserBlockRepository blockRepository,
                          AppUserRepository userRepository,
                          NotificationDispatcher notifications,
                          RateLimiter rateLimiter,
                          Clock clock) {
        this.messageRepository = messageRepository;
        this.conversationRepository = conversationRepository;
        this.participantRepository = participantRepository;
        this.blockRepository = blockRepository;
        this.userRepository = userRepository;
        this.notifications = notifications;
        this.rateLimiter = rateLimiter;
        this.clock = clock;
    }

    /** Posts a message from a caller who must already be a participant. */
    @Transactional
    public MessageResponse send(UUID userId, UUID conversationId, String body) {
        Conversation conversation = requireConversation(conversationId);
        ConversationParticipant sender = requireParticipant(conversationId, userId);
        String validated = validateBody(body);

        List<ConversationParticipant> others = participantRepository.findByConversationId(conversationId).stream()
                .filter(participant -> !participant.getUser().getId().equals(userId))
                .toList();
        for (ConversationParticipant other : others) {
            if (isBlocked(userId, other.getUser().getId())) {
                throw new ApiException(HttpStatus.FORBIDDEN, "message.blocked",
                        "You cannot message this person");
            }
        }

        rateLimiter.checkMessage(userId.toString());

        Message message = post(conversation, sender.getUser(), validated, others);
        return toResponse(message, userId);
    }

    /**
     * Posts the opening message of a system-initiated conversation (an invitation, or a
     * volunteer's first message to an organisation). Not subject to the per-user rate
     * limit or block check: the workflow that calls it has already authorised the sender.
     */
    @Transactional
    public void postSystemMessage(UUID conversationId, UUID senderId, String body) {
        if (body == null || body.isBlank()) {
            return;
        }
        Conversation conversation = requireConversation(conversationId);
        AppUser sender = userRepository.findById(senderId)
                .orElseThrow(() -> ApiException.notFound("Account"));
        String validated = validateBody(body);

        List<ConversationParticipant> others = participantRepository.findByConversationId(conversationId).stream()
                .filter(participant -> !participant.getUser().getId().equals(senderId))
                .toList();

        post(conversation, sender, validated, others);
    }

    @Transactional(readOnly = true)
    public PageResponse<MessageResponse> list(UUID userId, UUID conversationId, Pageable pageable) {
        requireParticipant(conversationId, userId);
        Page<Message> page = messageRepository.findByConversationIdAndDeletedAtIsNullOrderByCreatedAtDesc(conversationId, pageable);
        return PageResponse.of(page, message -> toResponse(message, userId));
    }

    /**
     * Retracts a message the caller sent.
     *
     * <p>Soft, not destructive: the row stays so the conversation's history and any
     * moderation report that refers to it remain intact, but the content stops being served
     * to anyone, including the sender. Only the sender may retract — a participant cannot
     * erase someone else's words.
     */
    @Transactional
    public void delete(UUID userId, UUID conversationId, UUID messageId) {
        requireParticipant(conversationId, userId);

        Message message = messageRepository.findById(messageId)
                .orElseThrow(() -> ApiException.notFound("Message"));

        // Checked rather than assumed: a message id from another conversation must not be
        // reachable just because the caller belongs to this one.
        if (!message.getConversation().getId().equals(conversationId)) {
            throw ApiException.notFound("Message");
        }
        if (message.getSender() == null || !message.getSender().getId().equals(userId)) {
            throw ApiException.forbidden("You can only retract your own messages");
        }
        if (message.getDeletedAt() != null) {
            return; // Already retracted; retracting again changes nothing.
        }

        message.setDeletedAt(Instant.now(clock));
    }

    @Transactional
    public void markRead(UUID userId, UUID conversationId) {
        ConversationParticipant participant = requireParticipant(conversationId, userId);
        participant.setLastReadAt(Instant.now(clock));
    }

    @Transactional(readOnly = true)
    public long unreadCount(UUID userId, UUID conversationId) {
        ConversationParticipant participant = requireParticipant(conversationId, userId);
        return messageRepository.countUnread(conversationId, userId, participant.getLastReadAt());
    }

    /** The number of conversations with at least one unread message, for the header badge. */
    @Transactional(readOnly = true)
    public long totalUnreadConversations(UUID userId) {
        return messageRepository.countConversationsWithUnread(userId);
    }

    // ------------------------------------------------------------------ internals

    private Message post(Conversation conversation, AppUser sender, String body,
                         List<ConversationParticipant> others) {
        Message message = new Message();
        message.setConversation(conversation);
        message.setSender(sender);
        message.setBody(body);
        messageRepository.save(message);

        conversation.setLastMessageAt(message.getCreatedAt());

        for (ConversationParticipant other : others) {
            notifications.dispatch(NotificationDispatcher.Request.of(other.getUser().getId(),
                            NotificationType.MESSAGE_RECEIVED, "New message",
                            sender.getDisplayName() + " sent you a message",
                            "/messages/" + conversation.getId())
                    .about("CONVERSATION", conversation.getId()));
        }
        return message;
    }

    private boolean isBlocked(UUID a, UUID b) {
        return blockRepository.existsByBlockerIdAndBlockedId(a, b)
                || blockRepository.existsByBlockerIdAndBlockedId(b, a);
    }

    private MessageResponse toResponse(Message message, UUID viewerId) {
        return new MessageResponse(
                message.getId(),
                message.getConversation().getId(),
                message.getSender().getId(),
                message.getSender().getDisplayName(),
                message.getBody(),
                message.getCreatedAt(),
                message.getSender().getId().equals(viewerId));
    }

    private Conversation requireConversation(UUID conversationId) {
        return conversationRepository.findById(conversationId)
                .orElseThrow(() -> ApiException.notFound("Conversation"));
    }

    /** Loads the caller's participant row, or 403 when they are not part of the conversation. */
    private ConversationParticipant requireParticipant(UUID conversationId, UUID userId) {
        return participantRepository.findByConversationIdAndUserId(conversationId, userId)
                .orElseThrow(() -> ApiException.forbidden("You are not part of this conversation"));
    }

    private String validateBody(String body) {
        if (body == null || body.isBlank()) {
            throw ApiException.badRequest("message.empty", "Message cannot be empty");
        }
        if (body.length() > MAX_BODY_LENGTH) {
            throw ApiException.badRequest("message.too_long",
                    "Messages are limited to " + MAX_BODY_LENGTH + " characters");
        }
        if (DISALLOWED_CONTROL_CHARS.matcher(body).find()) {
            throw ApiException.badRequest("message.invalid_characters",
                    "Messages cannot contain control characters");
        }
        return body;
    }
}
