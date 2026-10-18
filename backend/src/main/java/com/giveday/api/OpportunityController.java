package com.giveday.api;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.SlotStatus;
import com.giveday.dto.AttachOpportunityImageRequest;
import com.giveday.dto.OpportunityCreateRequest;
import com.giveday.dto.OpportunityDetailResponse;
import com.giveday.dto.OpportunityImageResponse;
import com.giveday.dto.OpportunitySaveResponse;
import com.giveday.dto.OpportunitySlotResponse;
import com.giveday.dto.OpportunityUpdateRequest;
import com.giveday.dto.PageResponse;
import com.giveday.dto.SlotCreateRequest;
import com.giveday.dto.SlotGenerateRequest;
import com.giveday.dto.SlotGenerateResponse;
import com.giveday.security.CurrentUser;
import com.giveday.service.MediaService;
import com.giveday.service.OpportunityService;
import com.giveday.service.OpportunitySlotService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@Tag(name = "Opportunities", description = "Volunteering opportunities, their dates and images")
public class OpportunityController {

    private final OpportunityService opportunityService;
    private final OpportunitySlotService slotService;
    private final MediaService mediaService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public OpportunityController(OpportunityService opportunityService,
                                 OpportunitySlotService slotService,
                                 MediaService mediaService,
                                 CurrentUser currentUser,
                                 GiveDayProperties properties) {
        this.opportunityService = opportunityService;
        this.slotService = slotService;
        this.mediaService = mediaService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    // ------------------------------------------------------------------ opportunities

    @GetMapping("/api/opportunities/{id}")
    @Operation(summary = "Opportunity detail")
    public OpportunityDetailResponse get(@PathVariable UUID id) {
        return opportunityService.get(id);
    }

    @PostMapping("/api/opportunities")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create an opportunity")
    public OpportunitySaveResponse create(@Valid @RequestBody OpportunityCreateRequest request) {
        return opportunityService.create(currentUser.requireId(), request.organisationId(),
                request.details());
    }

    @PutMapping("/api/opportunities/{id}")
    @Operation(summary = "Update an opportunity")
    public OpportunitySaveResponse update(@PathVariable UUID id,
                                          @Valid @RequestBody OpportunityUpdateRequest request) {
        return opportunityService.update(currentUser.requireId(), id, request.details());
    }

    @DeleteMapping("/api/opportunities/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Archive an opportunity")
    public void archive(@PathVariable UUID id) {
        opportunityService.archive(currentUser.requireId(), id);
    }

    @PostMapping("/api/opportunities/{id}/submit")
    @Operation(summary = "Submit an opportunity for approval")
    public OpportunityDetailResponse submit(@PathVariable UUID id) {
        return opportunityService.submit(currentUser.requireId(), id);
    }

    @PostMapping("/api/opportunities/{id}/confirm-availability")
    @Operation(summary = "Confirm the availability is still accurate")
    public OpportunityDetailResponse confirmAvailability(@PathVariable UUID id) {
        return opportunityService.confirmAvailability(currentUser.requireId(), id);
    }

    @PostMapping("/api/opportunities/{id}/archive")
    @Operation(summary = "Archive an opportunity")
    public OpportunityDetailResponse archiveExplicit(@PathVariable UUID id) {
        return opportunityService.archive(currentUser.requireId(), id);
    }

    @PostMapping("/api/opportunities/{id}/restore")
    @Operation(summary = "Restore an archived opportunity to draft")
    public OpportunityDetailResponse restore(@PathVariable UUID id) {
        return opportunityService.restore(currentUser.requireId(), id);
    }

    @GetMapping("/api/organisations/{orgId}/opportunities")
    @Operation(summary = "An organisation's opportunities")
    public PageResponse<OpportunityDetailResponse> listForOrganisation(
            @PathVariable UUID orgId,
            @RequestParam(required = false) ModerationStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return opportunityService.listForOrganisation(currentUser.requireId(), orgId, status,
                pageable(page, pageSize, Sort.by(Sort.Direction.DESC, "updatedAt")));
    }

    // ------------------------------------------------------------------ slots

    @GetMapping("/api/opportunities/{id}/slots")
    @Operation(summary = "Bookable dates for an opportunity")
    public List<OpportunitySlotResponse> slots(
            @PathVariable UUID id,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return slotService.listPublic(id, from, to);
    }

    @GetMapping("/api/opportunities/{id}/slots/manage")
    @Operation(summary = "All dates including past and closed, for the organisation")
    public List<OpportunitySlotResponse> manageSlots(@PathVariable UUID id) {
        return slotService.listForOrganisation(currentUser.requireId(), id);
    }

    @GetMapping("/api/opportunity-slots/{id}")
    @Operation(summary = "One bookable date")
    public OpportunitySlotResponse slot(@PathVariable UUID id) {
        return slotService.get(id);
    }

    @PostMapping("/api/opportunities/{id}/slots")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Add a bookable date")
    public OpportunitySlotResponse createSlot(@PathVariable UUID id,
                                              @Valid @RequestBody SlotCreateRequest request) {
        return slotService.create(currentUser.requireId(), id, request);
    }

    @PostMapping("/api/opportunities/{id}/slots/generate")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Generate repeating dates from a pattern")
    public SlotGenerateResponse generateSlots(@PathVariable UUID id,
                                              @Valid @RequestBody SlotGenerateRequest request) {
        return slotService.generate(currentUser.requireId(), id, request);
    }

    @PutMapping("/api/opportunity-slots/{id}")
    @Operation(summary = "Update a bookable date")
    public OpportunitySlotResponse updateSlot(@PathVariable UUID id,
                                              @Valid @RequestBody com.giveday.dto.SlotUpdateRequest request) {
        return slotService.update(currentUser.requireId(), id, request);
    }

    @DeleteMapping("/api/opportunity-slots/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete a bookable date that has no accepted bookings")
    public void deleteSlot(@PathVariable UUID id) {
        slotService.delete(currentUser.requireId(), id);
    }

    @PostMapping("/api/opportunity-slots/{id}/cancel")
    @Operation(summary = "Cancel a date")
    public OpportunitySlotResponse cancelSlot(@PathVariable UUID id) {
        return slotService.changeStatus(currentUser.requireId(), id, SlotStatus.CANCELLED);
    }

    @PostMapping("/api/opportunity-slots/{id}/close")
    @Operation(summary = "Stop taking bookings for a date")
    public OpportunitySlotResponse closeSlot(@PathVariable UUID id) {
        return slotService.changeStatus(currentUser.requireId(), id, SlotStatus.CLOSED);
    }

    @PostMapping("/api/opportunity-slots/{id}/open")
    @Operation(summary = "Reopen a date for bookings")
    public OpportunitySlotResponse openSlot(@PathVariable UUID id) {
        return slotService.changeStatus(currentUser.requireId(), id, SlotStatus.OPEN);
    }

    // ------------------------------------------------------------------ images

    @GetMapping("/api/opportunities/{id}/images")
    @Operation(summary = "Images attached to an opportunity")
    public List<OpportunityImageResponse> images(@PathVariable UUID id) {
        return mediaService.listOpportunityImages(id);
    }

    @PostMapping("/api/opportunities/{id}/images")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Attach an uploaded image to an opportunity")
    public OpportunityImageResponse attachImage(@PathVariable UUID id,
                                                @Valid @RequestBody AttachOpportunityImageRequest request) {
        return mediaService.attachToOpportunity(currentUser.requireId(), id, request);
    }

    @DeleteMapping("/api/opportunities/{id}/images/{imageId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Detach an image from an opportunity")
    public void detachImage(@PathVariable UUID id, @PathVariable UUID imageId) {
        mediaService.detachFromOpportunity(currentUser.requireId(), id, imageId);
    }

    @PutMapping("/api/opportunities/{id}/images/{imageId}/primary")
    @Operation(summary = "Make an image the primary one")
    public OpportunityImageResponse makePrimary(@PathVariable UUID id, @PathVariable UUID imageId) {
        return mediaService.makePrimary(currentUser.requireId(), id, imageId);
    }

    private Pageable pageable(int page, Integer pageSize, Sort sort) {
        int size = pageSize == null ? properties.search().defaultPageSize() : pageSize;
        int clamped = Math.max(1, Math.min(size, properties.search().maxPageSize()));
        return PageRequest.of(Math.max(0, page), clamped, sort);
    }
}
