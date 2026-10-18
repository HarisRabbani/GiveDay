package com.giveday.dto;

import java.util.List;

/** Combined payload for {@code GET /api/reference/all}, one round trip for a new client. */
public record ReferenceDataResponse(
        List<ActivityTypeDto> activityTypes,
        List<CauseTypeDto> causeTypes,
        List<PhysicalLevelDto> physicalLevels,
        List<ReportReasonDto> reportReasons) {
}
