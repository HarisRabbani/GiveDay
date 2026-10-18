package com.giveday.api;

import com.giveday.config.GiveDayProperties;
import com.giveday.dto.ConversationDetailResponse;
import com.giveday.dto.ConversationSummaryResponse;
import com.giveday.dto.CountResponse;
import com.giveday.dto.MessageResponse;
import com.giveday.dto.PageResponse;
import com.giveday.dto.SendMessageRequest;
import com.giveday.dto.StartConversationRequest;
import com.giveday.security.CurrentUser;
import com.giveday.service.ConversationService;
import com.giveday.service.MessageService;
import com.giveday.support.ApiException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@Tag(name = "Messaging", description = "Internal conversations between volunteers and organisations")
public class ConversationController {

    private final ConversationService conversationService;
    private final MessageService messageService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public ConversationController(ConversationService conversationService,
                                  MessageService messageService,
                                  CurrentUser currentUser,
                                  GiveDayProperties properties) {
        this.conversationService = conversationService;
        this.messageService = messageService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @GetMapping("/api/conversations")
    @Operation(summary = "The caller's conversations")
    public PageResponse<ConversationSummaryResponse> list(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return conversationService.list(currentUser.requireId(), pageable(page, pageSize));
    }

    @GetMapping("/api/conversations/{id}")
    @Operation(summary = "One conversation, visible only to its participants")
    public ConversationDetailResponse get(@PathVariable UUID id) {
        return conversationService.get(currentUser.requireId(), id);
    }

    @GetMapping("/api/conversations/{id}/messages")
    @Operation(summary = "Messages in a conversation")
    public PageResponse<MessageResponse> messages(
            @PathVariable UUID id,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return messageService.list(currentUser.requireId(), id, pageable(page, pageSize));
    }

    @PostMapping("/api/conversations/{id}/messages")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Post a message")
    public MessageResponse post(@PathVariable UUID id, @Valid @RequestBody SendMessageRequest request) {
        return messageService.send(currentUser.requireId(), id, request.body());
    }

    @DeleteMapping("/api/conversations/{id}/messages/{messageId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Retract a message you sent")
    public void deleteMessage(@PathVariable UUID id, @PathVariable UUID messageId) {
        messageService.delete(currentUser.requireId(), id, messageId);
    }

    @PostMapping("/api/conversations/{id}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Mark a conversation as read")
    public void read(@PathVariable UUID id) {
        messageService.markRead(currentUser.requireId(), id);
    }

    @GetMapping("/api/conversations/unread-count")
    @Operation(summary = "Conversations with unread messages, for the header badge")
    public CountResponse unreadCount() {
        return new CountResponse(messageService.totalUnreadConversations(currentUser.requireId()));
    }

    @PostMapping("/api/conversations/start")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Start or find a conversation about an opportunity, booking or invitation")
    public ConversationDetailResponse start(@Valid @RequestBody StartConversationRequest request) {
        UUID userId = currentUser.requireId();
        UUID conversationId;
        if (request.opportunityId() != null) {
            conversationId = conversationService.startOpportunityConversation(userId, request.opportunityId(),
                    request.message());
        } else if (request.bookingId() != null) {
            conversationId = conversationService.startOrFindBookingConversation(request.bookingId());
        } else if (request.invitationId() != null) {
            conversationId = conversationService.startOrFindInvitationConversation(request.invitationId(),
                    request.message());
        } else {
            throw ApiException.badRequest("conversation.start_target_required",
                    "Provide an opportunityId, bookingId or invitationId");
        }
        return conversationService.get(userId, conversationId);
    }

    private Pageable pageable(int page, Integer pageSize) {
        int size = pageSize == null ? properties.search().defaultPageSize() : pageSize;
        int clamped = Math.max(1, Math.min(size, properties.search().maxPageSize()));
        return PageRequest.of(Math.max(0, page), clamped, Sort.unsorted());
    }
}
