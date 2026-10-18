package com.giveday.api;

import com.giveday.dto.ActivityTypeDto;
import com.giveday.dto.CauseTypeDto;
import com.giveday.dto.PhysicalLevelDto;
import com.giveday.dto.ReferenceDataResponse;
import com.giveday.dto.ReportReasonDto;
import com.giveday.service.ReferenceDataService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * The database-driven reference values the UI needs to render its filters and forms.
 */
@RestController
@RequestMapping("/api/reference")
@Tag(name = "Reference data", description = "Activity types, causes, physical levels and report reasons")
public class ReferenceController {

    private final ReferenceDataService referenceData;

    public ReferenceController(ReferenceDataService referenceData) {
        this.referenceData = referenceData;
    }

    @GetMapping("/all")
    @Operation(summary = "Every reference list in one call")
    public ReferenceDataResponse all() {
        return referenceData.all();
    }

    @GetMapping("/activity-types")
    @Operation(summary = "Activity types")
    public List<ActivityTypeDto> activityTypes() {
        return referenceData.activityTypes();
    }

    @GetMapping("/cause-types")
    @Operation(summary = "Causes")
    public List<CauseTypeDto> causeTypes() {
        return referenceData.causeTypes();
    }

    @GetMapping("/physical-levels")
    @Operation(summary = "Physical activity levels")
    public List<PhysicalLevelDto> physicalLevels() {
        return referenceData.physicalLevels();
    }

    @GetMapping("/report-reasons")
    @Operation(summary = "Reasons a user can report content")
    public List<ReportReasonDto> reportReasons() {
        return referenceData.reportReasons();
    }
}
