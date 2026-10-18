package com.giveday.admin;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.MediaModerationStatus;
import com.giveday.domain.ModerationActionType;
import com.giveday.dto.AdminMediaResponse;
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
@RequestMapping("/api/admin/media")
@PreAuthorize("hasRole('PLATFORM_ADMIN')")
@Tag(name = "Admin", description = "Platform administration")
public class AdminMediaController {

    private final AdminMediaService mediaService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public AdminMediaController(AdminMediaService mediaService, CurrentUser currentUser,
                                GiveDayProperties properties) {
        this.mediaService = mediaService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @GetMapping
    @Operation(summary = "Media queue, defaulting to images awaiting approval")
    public PageResponse<AdminMediaResponse> search(
            @RequestParam(required = false) MediaModerationStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        Pageable pageable = AdminPaging.of(properties, page, pageSize,
                // A work queue, so oldest first: whatever has been waiting longest is dealt
                // with first, and nothing is left to starve at the bottom of the list.
                Sort.by(Sort.Direction.ASC, "createdAt"));
        return mediaService.search(status, pageable);
    }

    @PostMapping("/{id}/approve")
    @Operation(summary = "Approve an uploaded image")
    public AdminMediaResponse approve(@PathVariable UUID id,
                                      @RequestBody(required = false) ModerationDecisionRequest request) {
        String reason = request == null ? null : request.reason();
        return mediaService.decide(currentUser.requireId(), id, ModerationActionType.APPROVE, reason);
    }

    @PostMapping("/{id}/reject")
    @Operation(summary = "Reject an uploaded image")
    public AdminMediaResponse reject(@PathVariable UUID id, @RequestBody ModerationDecisionRequest request) {
        return mediaService.decide(currentUser.requireId(), id, ModerationActionType.REJECT, request.reason());
    }
}
