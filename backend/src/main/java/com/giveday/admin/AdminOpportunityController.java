package com.giveday.admin;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.ModerationActionType;
import com.giveday.domain.ModerationStatus;
import com.giveday.dto.AdminOpportunityResponse;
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
@RequestMapping("/api/admin/opportunities")
@PreAuthorize("hasRole('PLATFORM_ADMIN')")
@Tag(name = "Admin", description = "Platform administration")
public class AdminOpportunityController {

    private final AdminOpportunityService opportunityService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public AdminOpportunityController(AdminOpportunityService opportunityService,
                                      CurrentUser currentUser,
                                      GiveDayProperties properties) {
        this.opportunityService = opportunityService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @GetMapping
    @Operation(summary = "Opportunity queue, defaulting to those awaiting approval")
    public PageResponse<AdminOpportunityResponse> search(
            @RequestParam(required = false) ModerationStatus status,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        Pageable pageable = AdminPaging.of(properties, page, pageSize,
                // A work queue, so oldest first: whatever has been waiting longest is dealt
                // with first, and nothing is left to starve at the bottom of the list.
                Sort.by(Sort.Direction.ASC, "submittedAt"));
        return opportunityService.search(status, q, pageable);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Opportunity detail for a moderation decision")
    public AdminOpportunityResponse get(@PathVariable UUID id) {
        return opportunityService.get(id);
    }

    @PostMapping("/{id}/approve")
    @Operation(summary = "Approve and publish an opportunity")
    public AdminOpportunityResponse approve(@PathVariable UUID id,
                                            @RequestBody(required = false) ModerationDecisionRequest request) {
        return decide(id, ModerationActionType.APPROVE, request);
    }

    @PostMapping("/{id}/reject")
    @Operation(summary = "Reject an opportunity")
    public AdminOpportunityResponse reject(@PathVariable UUID id, @RequestBody ModerationDecisionRequest request) {
        return decide(id, ModerationActionType.REJECT, request);
    }

    @PostMapping("/{id}/request-changes")
    @Operation(summary = "Ask the organisation to amend the opportunity")
    public AdminOpportunityResponse requestChanges(@PathVariable UUID id,
                                                   @RequestBody ModerationDecisionRequest request) {
        return decide(id, ModerationActionType.REQUEST_CHANGES, request);
    }

    @PostMapping("/{id}/suspend")
    @Operation(summary = "Suspend an opportunity")
    public AdminOpportunityResponse suspend(@PathVariable UUID id, @RequestBody ModerationDecisionRequest request) {
        return decide(id, ModerationActionType.SUSPEND, request);
    }

    @PostMapping("/{id}/archive")
    @Operation(summary = "Archive an opportunity")
    public AdminOpportunityResponse archive(@PathVariable UUID id,
                                            @RequestBody(required = false) ModerationDecisionRequest request) {
        return decide(id, ModerationActionType.ARCHIVE, request);
    }

    @PostMapping("/{id}/restore")
    @Operation(summary = "Restore a suspended or archived opportunity")
    public AdminOpportunityResponse restore(@PathVariable UUID id,
                                            @RequestBody(required = false) ModerationDecisionRequest request) {
        return decide(id, ModerationActionType.RESTORE, request);
    }

    private AdminOpportunityResponse decide(UUID id, ModerationActionType action, ModerationDecisionRequest request) {
        String reason = request == null ? null : request.reason();
        return opportunityService.decide(currentUser.requireId(), id, action, reason);
    }
}
