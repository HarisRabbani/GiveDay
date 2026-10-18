package com.giveday.api;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.Booking;
import com.giveday.domain.BookingStatus;
import com.giveday.dto.BookingCancelRequest;
import com.giveday.dto.BookingDecisionRequest;
import com.giveday.dto.BookingRequest;
import com.giveday.dto.BookingResponse;
import com.giveday.dto.PageResponse;
import com.giveday.dto.VolunteeringHistoryResponse;
import com.giveday.dto.WaitlistEntryResponse;
import com.giveday.dto.WaitlistJoinRequest;
import com.giveday.dto.VolunteerSummaryDto;
import com.giveday.mapper.BookingMapper;
import com.giveday.security.CurrentUser;
import com.giveday.service.BookingService;
import com.giveday.service.VolunteeringRecordService;
import com.giveday.support.ApiException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@Tag(name = "Bookings", description = "Requesting, confirming and recording volunteering")
public class BookingController {

    private final BookingService bookingService;
    private final VolunteeringRecordService recordService;
    private final BookingMapper bookingMapper;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public BookingController(BookingService bookingService,
                             VolunteeringRecordService recordService,
                             BookingMapper bookingMapper,
                             CurrentUser currentUser,
                             GiveDayProperties properties) {
        this.bookingService = bookingService;
        this.recordService = recordService;
        this.bookingMapper = bookingMapper;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @PostMapping("/api/bookings")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Request a place on a date")
    public BookingResponse request(@Valid @RequestBody BookingRequest request) {
        return bookingService.request(currentUser.requireId(), request);
    }

    @GetMapping("/api/bookings/mine")
    @Operation(summary = "The caller's bookings")
    public PageResponse<BookingResponse> mine(
            @RequestParam(required = false) BookingStatus status,
            @RequestParam(defaultValue = "false") boolean upcoming,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return bookingService.listForVolunteer(currentUser.requireId(), status, upcoming,
                pageable(page, pageSize));
    }

    @GetMapping("/api/bookings/{id}")
    @Operation(summary = "One booking")
    public BookingResponse get(@PathVariable UUID id) {
        return bookingService.get(currentUser.requireId(), id);
    }

    @PostMapping("/api/bookings/{id}/withdraw")
    @Operation(summary = "Withdraw a request that has not been answered")
    public BookingResponse withdraw(@PathVariable UUID id) {
        return bookingService.withdraw(currentUser.requireId(), id);
    }

    @PostMapping("/api/bookings/{id}/cancel")
    @Operation(summary = "Cancel a confirmed booking")
    public BookingResponse cancel(@PathVariable UUID id,
                                  @Valid @RequestBody BookingCancelRequest request) {
        return bookingService.cancel(currentUser.requireId(), id, request.cancellationReason());
    }

    @PostMapping("/api/bookings/{id}/accept")
    @Operation(summary = "Accept a booking request")
    public BookingResponse accept(@PathVariable UUID id,
                                  @RequestBody(required = false) BookingDecisionRequest request) {
        return bookingService.accept(currentUser.requireId(), id,
                request == null ? null : request.organisationResponse());
    }

    @PostMapping("/api/bookings/{id}/decline")
    @Operation(summary = "Decline a booking request")
    public BookingResponse decline(@PathVariable UUID id,
                                   @RequestBody(required = false) BookingDecisionRequest request) {
        return bookingService.decline(currentUser.requireId(), id,
                request == null ? null : request.organisationResponse());
    }

    @PostMapping("/api/bookings/{id}/complete")
    @Operation(summary = "Record that the session happened")
    public BookingResponse complete(@PathVariable UUID id) {
        return bookingService.complete(currentUser.requireId(), id);
    }

    @PostMapping("/api/bookings/{id}/no-show")
    @Operation(summary = "Record that the volunteers did not attend")
    public BookingResponse noShow(@PathVariable UUID id) {
        return bookingService.markNoShow(currentUser.requireId(), id);
    }

    @GetMapping("/api/bookings/{id}/calendar.ics")
    @Operation(summary = "Download the booking as a calendar file")
    public ResponseEntity<byte[]> calendar(@PathVariable UUID id) {
        var download = recordService.calendarFor(currentUser.requireId(), id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("text/calendar; charset=UTF-8"))
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"" + download.filename() + "\"")
                .body(download.content());
    }

    @GetMapping("/api/bookings/{id}/confirmation.pdf")
    @Operation(summary = "Download a volunteering confirmation for an employer")
    public ResponseEntity<byte[]> confirmation(@PathVariable UUID id) {
        var download = recordService.confirmationFor(currentUser.requireId(), id);
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"" + download.filename() + "\"")
                .body(download.content());
    }

    @GetMapping("/api/organisations/{orgId}/bookings")
    @Operation(summary = "Booking requests for an organisation, filterable by status, "
            + "date range, opportunity or a single date")
    public PageResponse<BookingResponse> forOrganisation(
            @PathVariable UUID orgId,
            @RequestParam(required = false) BookingStatus status,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) UUID opportunityId,
            @RequestParam(required = false) UUID slotId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return bookingService.listForOrganisation(currentUser.requireId(), orgId, status, from, to,
                opportunityId, slotId, pageable(page, pageSize));
    }

    @GetMapping("/api/organisations/{orgId}/upcoming-teams")
    @Operation(summary = "Confirmed volunteer teams coming up")
    public PageResponse<BookingResponse> upcomingTeams(
            @PathVariable UUID orgId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return bookingService.upcomingTeams(currentUser.requireId(), orgId, pageable(page, pageSize));
    }

    @GetMapping("/api/my/history")
    @Operation(summary = "Completed volunteering")
    public PageResponse<VolunteeringHistoryResponse> history(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return recordService.history(currentUser.requireId(), pageable(page, pageSize));
    }

    // ------------------------------------------------------------------ waitlist

    @PostMapping("/api/opportunity-slots/{id}/waitlist")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Join the waiting list for a full date")
    public void joinWaitlist(@PathVariable UUID id,
                             @RequestBody(required = false) WaitlistJoinRequest request) {
        bookingService.joinWaitlist(currentUser.requireId(), id,
                request == null ? 1 : request.partySize());
    }

    @DeleteMapping("/api/opportunity-slots/{id}/waitlist")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Leave a waiting list")
    public void leaveWaitlist(@PathVariable UUID id) {
        bookingService.leaveWaitlist(currentUser.requireId(), id);
    }

    @PostMapping("/api/opportunity-slots/{id}/waitlist/claim")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Take up a place offered to you from the waiting list")
    public BookingResponse claimWaitlistOffer(@PathVariable UUID id) {
        return bookingService.claimWaitlistOffer(currentUser.requireId(), id);
    }

    @GetMapping("/api/opportunity-slots/{id}/waitlist")
    @Operation(summary = "Who is waiting for a place")
    public List<WaitlistEntryResponse> waitlist(@PathVariable UUID id) {
        return bookingService.listWaitlist(currentUser.requireId(), id).stream()
                .map(entry -> new WaitlistEntryResponse(
                        entry.getId(),
                        entry.getSlot().getId(),
                        new VolunteerSummaryDto(entry.getUser().getId(),
                                entry.getUser().getDisplayName()),
                        entry.getPartySize(),
                        entry.getStatus(),
                        entry.getNotifiedAt(),
                        entry.getCreatedAt()))
                .toList();
    }

    private Pageable pageable(int page, Integer pageSize) {
        int size = pageSize == null ? properties.search().defaultPageSize() : pageSize;
        int clamped = Math.max(1, Math.min(size, properties.search().maxPageSize()));
        return PageRequest.of(Math.max(0, page), clamped, Sort.unsorted());
    }
}
