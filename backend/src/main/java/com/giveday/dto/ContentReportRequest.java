package com.giveday.dto;

import com.giveday.domain.ReportEntityType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record ContentReportRequest(
        @NotNull ReportEntityType entityType,
        @NotNull UUID entityId,
        @NotBlank String reasonCode,
        @Size(max = 2000) String details) {
}
