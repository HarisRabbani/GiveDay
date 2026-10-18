package com.giveday.dto;

import com.giveday.domain.ReportStatus;
import jakarta.validation.constraints.NotNull;

public record ReportStatusUpdateRequest(
        @NotNull ReportStatus status,
        String adminNotes) {
}
