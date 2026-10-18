package com.giveday.admin;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.OrganisationStatus;
import com.giveday.dto.AdminOrganisationResponse;
import com.giveday.dto.ModerationDecisionRequest;
import com.giveday.dto.PageResponse;
import com.giveday.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/admin/organisations")
@PreAuthorize("hasRole('PLATFORM_ADMIN')")
@Tag(name = "Admin", description = "Platform administration")
public class AdminOrganisationController {

    private final AdminOrganisationService organisationService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public AdminOrganisationController(AdminOrganisationService organisationService,
                                       CurrentUser currentUser,
                                       GiveDayProperties properties) {
        this.organisationService = organisationService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @GetMapping
    @Operation(summary = "Organisation queue, defaulting to those awaiting verification")
    public PageResponse<AdminOrganisationResponse> search(
            @RequestParam(required = false) OrganisationStatus status,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        Pageable pageable = AdminPaging.of(properties, page, pageSize,
                // A work queue, so oldest first: whatever has been waiting longest is dealt
                // with first, and nothing is left to starve at the bottom of the list.
                Sort.by(Sort.Direction.ASC, "verificationSubmittedAt"));
        return organisationService.search(status, q, pageable);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Organisation detail for a moderation decision")
    public AdminOrganisationResponse get(@PathVariable UUID id) {
        return organisationService.get(id);
    }

    @PostMapping("/{id}/approve")
    @Operation(summary = "Verify an organisation")
    public AdminOrganisationResponse approve(@PathVariable UUID id,
                                             @RequestBody(required = false) ModerationDecisionRequest request) {
        return organisationService.approve(currentUser.requireId(), id, reasonOf(request));
    }

    @PostMapping("/{id}/reject")
    @Operation(summary = "Reject an organisation's verification application")
    public AdminOrganisationResponse reject(@PathVariable UUID id,
                                            @RequestBody ModerationDecisionRequest request) {
        return organisationService.reject(currentUser.requireId(), id, reasonOf(request));
    }

    @PostMapping("/{id}/request-changes")
    @Operation(summary = "Ask the organisation to amend its application")
    public AdminOrganisationResponse requestChanges(@PathVariable UUID id,
                                                    @RequestBody ModerationDecisionRequest request) {
        return organisationService.requestChanges(currentUser.requireId(), id, reasonOf(request));
    }

    @PostMapping("/{id}/suspend")
    @Operation(summary = "Suspend an organisation and its approved opportunities")
    public AdminOrganisationResponse suspend(@PathVariable UUID id,
                                             @RequestBody ModerationDecisionRequest request) {
        return organisationService.suspend(currentUser.requireId(), id, reasonOf(request));
    }

    @PostMapping("/{id}/restore")
    @Operation(summary = "Restore a suspended organisation and its opportunities")
    public AdminOrganisationResponse restore(@PathVariable UUID id,
                                             @RequestBody(required = false) ModerationDecisionRequest request) {
        return organisationService.restore(currentUser.requireId(), id, reasonOf(request));
    }

    private String reasonOf(ModerationDecisionRequest request) {
        return request == null ? null : request.reason();
    }
}
