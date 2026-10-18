package com.giveday.api;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.InvitationStatus;
import com.giveday.dto.InvitationResponse;
import com.giveday.dto.InvitationSendRequest;
import com.giveday.dto.PageResponse;
import com.giveday.security.CurrentUser;
import com.giveday.service.InvitationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@Tag(name = "Invitations", description = "Organisations inviting volunteers who published availability")
public class InvitationController {

    private final InvitationService invitationService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public InvitationController(InvitationService invitationService,
                                CurrentUser currentUser,
                                GiveDayProperties properties) {
        this.invitationService = invitationService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @PostMapping("/api/invitations")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Invite a volunteer to an opportunity")
    public InvitationResponse send(@Valid @RequestBody InvitationSendRequest request) {
        return invitationService.send(currentUser.requireId(), request);
    }

    @GetMapping("/api/invitations/mine")
    @Operation(summary = "Invitations addressed to the caller")
    public PageResponse<InvitationResponse> mine(
            @RequestParam(required = false) InvitationStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return invitationService.listForRecipient(currentUser.requireId(), status,
                pageable(page, pageSize));
    }

    @GetMapping("/api/organisations/{orgId}/invitations")
    @Operation(summary = "Invitations an organisation has sent")
    public PageResponse<InvitationResponse> forOrganisation(
            @PathVariable UUID orgId,
            @RequestParam(required = false) InvitationStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return invitationService.listForOrganisation(currentUser.requireId(), orgId, status,
                pageable(page, pageSize));
    }

    @GetMapping("/api/invitations/{id}")
    @Operation(summary = "One invitation")
    public InvitationResponse get(@PathVariable UUID id) {
        return invitationService.get(currentUser.requireId(), id);
    }

    @PostMapping("/api/invitations/{id}/accept")
    @Operation(summary = "Accept an invitation")
    public InvitationResponse accept(@PathVariable UUID id) {
        return invitationService.accept(currentUser.requireId(), id);
    }

    @PostMapping("/api/invitations/{id}/decline")
    @Operation(summary = "Decline an invitation")
    public InvitationResponse decline(@PathVariable UUID id) {
        return invitationService.decline(currentUser.requireId(), id);
    }

    @PostMapping("/api/invitations/{id}/withdraw")
    @Operation(summary = "Withdraw an invitation")
    public InvitationResponse withdraw(@PathVariable UUID id) {
        return invitationService.withdraw(currentUser.requireId(), id);
    }

    private Pageable pageable(int page, Integer pageSize) {
        int size = pageSize == null ? properties.search().defaultPageSize() : pageSize;
        int clamped = Math.max(1, Math.min(size, properties.search().maxPageSize()));
        return PageRequest.of(Math.max(0, page), clamped, Sort.unsorted());
    }
}
