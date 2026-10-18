package com.giveday.admin;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.AvailabilityPostStatus;
import com.giveday.domain.ModerationActionType;
import com.giveday.dto.AdminAvailabilityPostResponse;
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
@RequestMapping("/api/admin/availability-posts")
@PreAuthorize("hasRole('PLATFORM_ADMIN')")
@Tag(name = "Admin", description = "Platform administration")
public class AdminAvailabilityPostController {

    private final AdminAvailabilityPostService availabilityPostService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public AdminAvailabilityPostController(AdminAvailabilityPostService availabilityPostService,
                                           CurrentUser currentUser,
                                           GiveDayProperties properties) {
        this.availabilityPostService = availabilityPostService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @GetMapping
    @Operation(summary = "Availability post queue, defaulting to those awaiting approval")
    public PageResponse<AdminAvailabilityPostResponse> search(
            @RequestParam(required = false) AvailabilityPostStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        Pageable pageable = AdminPaging.of(properties, page, pageSize,
                // A work queue, so oldest first: whatever has been waiting longest is dealt
                // with first, and nothing is left to starve at the bottom of the list.
                Sort.by(Sort.Direction.ASC, "submittedAt"));
        return availabilityPostService.search(status, pageable);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Availability post detail for a moderation decision")
    public AdminAvailabilityPostResponse get(@PathVariable UUID id) {
        return availabilityPostService.get(id);
    }

    @PostMapping("/{id}/approve")
    @Operation(summary = "Approve and publish an availability post")
    public AdminAvailabilityPostResponse approve(@PathVariable UUID id,
                                                 @RequestBody(required = false) ModerationDecisionRequest request) {
        return decide(id, ModerationActionType.APPROVE, request);
    }

    @PostMapping("/{id}/reject")
    @Operation(summary = "Reject an availability post")
    public AdminAvailabilityPostResponse reject(@PathVariable UUID id,
                                                @RequestBody ModerationDecisionRequest request) {
        return decide(id, ModerationActionType.REJECT, request);
    }

    @PostMapping("/{id}/request-changes")
    @Operation(summary = "Ask the volunteer to amend the post")
    public AdminAvailabilityPostResponse requestChanges(@PathVariable UUID id,
                                                        @RequestBody ModerationDecisionRequest request) {
        return decide(id, ModerationActionType.REQUEST_CHANGES, request);
    }

    @PostMapping("/{id}/suspend")
    @Operation(summary = "Suspend an availability post")
    public AdminAvailabilityPostResponse suspend(@PathVariable UUID id,
                                                 @RequestBody ModerationDecisionRequest request) {
        return decide(id, ModerationActionType.SUSPEND, request);
    }

    private AdminAvailabilityPostResponse decide(UUID id, ModerationActionType action,
                                                 ModerationDecisionRequest request) {
        String reason = request == null ? null : request.reason();
        return availabilityPostService.decide(currentUser.requireId(), id, action, reason);
    }
}
