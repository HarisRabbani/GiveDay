package com.giveday.admin;

import com.giveday.admin.ModerationAuditService.AuditEntryResponse;
import com.giveday.config.GiveDayProperties;
import com.giveday.dto.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/admin/audit")
@PreAuthorize("hasRole('PLATFORM_ADMIN')")
@Tag(name = "Admin", description = "Platform administration")
public class AdminAuditController {

    private final ModerationAuditService moderationAuditService;
    private final GiveDayProperties properties;

    public AdminAuditController(ModerationAuditService moderationAuditService, GiveDayProperties properties) {
        this.moderationAuditService = moderationAuditService;
        this.properties = properties;
    }

    @GetMapping
    @Operation(summary = "The moderation audit trail, filterable by entity or administrator")
    public PageResponse<AuditEntryResponse> search(
            @RequestParam(required = false) String entityType,
            @RequestParam(required = false) UUID entityId,
            @RequestParam(required = false) UUID adminUserId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        Pageable pageable = AdminPaging.of(properties, page, pageSize,
                Sort.by(Sort.Direction.DESC, "createdAt"));
        return moderationAuditService.search(entityType, entityId, adminUserId, pageable);
    }
}
