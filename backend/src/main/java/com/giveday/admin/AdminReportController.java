package com.giveday.admin;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.ReportStatus;
import com.giveday.dto.AdminReportResponse;
import com.giveday.dto.PageResponse;
import com.giveday.dto.ReportStatusUpdateRequest;
import com.giveday.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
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
@RequestMapping("/api/admin/reports")
@PreAuthorize("hasRole('PLATFORM_ADMIN')")
@Tag(name = "Admin", description = "Platform administration")
public class AdminReportController {

    private final AdminReportService reportService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public AdminReportController(AdminReportService reportService, CurrentUser currentUser,
                                 GiveDayProperties properties) {
        this.reportService = reportService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @GetMapping
    @Operation(summary = "Report queue, defaulting to open and investigating reports")
    public PageResponse<AdminReportResponse> search(
            @RequestParam(required = false) ReportStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        Pageable pageable = AdminPaging.of(properties, page, pageSize,
                // A work queue, so oldest first: whatever has been waiting longest is dealt
                // with first, and nothing is left to starve at the bottom of the list.
                Sort.by(Sort.Direction.ASC, "createdAt"));
        return reportService.search(status, pageable);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Report detail, with a summary of the reported content")
    public AdminReportResponse get(@PathVariable UUID id) {
        return reportService.get(id);
    }

    @PostMapping("/{id}/status")
    @Operation(summary = "Update a report's status")
    public AdminReportResponse updateStatus(@PathVariable UUID id, @Valid @RequestBody ReportStatusUpdateRequest request) {
        return reportService.updateStatus(currentUser.requireId(), id, request.status(), request.adminNotes());
    }
}
