package com.giveday.api;

import com.giveday.config.GiveDayProperties;
import com.giveday.dto.ContentReportRequest;
import com.giveday.dto.ContentReportResponse;
import com.giveday.dto.PageResponse;
import com.giveday.security.CurrentUser;
import com.giveday.service.ContentReportService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Reports", description = "Reporting content that breaks the rules")
public class ContentReportController {

    private final ContentReportService reportService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public ContentReportController(ContentReportService reportService, CurrentUser currentUser,
                                   GiveDayProperties properties) {
        this.reportService = reportService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @PostMapping("/api/reports")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Report a piece of content")
    public ContentReportResponse create(@Valid @RequestBody ContentReportRequest request) {
        return reportService.create(currentUser.requireId(), request);
    }

    @GetMapping("/api/reports/mine")
    @Operation(summary = "Reports the caller has raised")
    public PageResponse<ContentReportResponse> mine(@RequestParam(defaultValue = "0") int page,
                                                    @RequestParam(required = false) Integer pageSize) {
        return reportService.listMine(currentUser.requireId(), pageable(page, pageSize));
    }

    private Pageable pageable(int page, Integer pageSize) {
        int size = pageSize == null ? properties.search().defaultPageSize() : pageSize;
        int clamped = Math.max(1, Math.min(size, properties.search().maxPageSize()));
        return PageRequest.of(Math.max(0, page), clamped, Sort.unsorted());
    }
}
