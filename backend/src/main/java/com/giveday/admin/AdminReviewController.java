package com.giveday.admin;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.ReviewStatus;
import com.giveday.dto.AdminReviewResponse;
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
@RequestMapping("/api/admin/reviews")
@PreAuthorize("hasRole('PLATFORM_ADMIN')")
@Tag(name = "Admin", description = "Platform administration")
public class AdminReviewController {

    private final AdminReviewService reviewService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public AdminReviewController(AdminReviewService reviewService, CurrentUser currentUser,
                                 GiveDayProperties properties) {
        this.reviewService = reviewService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @GetMapping
    @Operation(summary = "Review queue, optionally filtered by status and to reported reviews only")
    public PageResponse<AdminReviewResponse> search(
            @RequestParam(required = false) ReviewStatus status,
            @RequestParam(defaultValue = "false") boolean reportedOnly,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        Pageable pageable = AdminPaging.of(properties, page, pageSize,
                Sort.by(Sort.Direction.DESC, "createdAt"));
        return reviewService.search(status, reportedOnly, pageable);
    }

    @PostMapping("/{id}/suspend")
    @Operation(summary = "Suspend a review")
    public AdminReviewResponse suspend(@PathVariable UUID id, @RequestBody ModerationDecisionRequest request) {
        return reviewService.suspend(currentUser.requireId(), id, request.reason());
    }

    @PostMapping("/{id}/restore")
    @Operation(summary = "Restore a suspended review")
    public AdminReviewResponse restore(@PathVariable UUID id,
                                       @RequestBody(required = false) ModerationDecisionRequest request) {
        return reviewService.restore(currentUser.requireId(), id, request == null ? null : request.reason());
    }

    @PostMapping("/{id}/remove")
    @Operation(summary = "Permanently remove a review")
    public AdminReviewResponse remove(@PathVariable UUID id, @RequestBody ModerationDecisionRequest request) {
        return reviewService.remove(currentUser.requireId(), id, request.reason());
    }
}
