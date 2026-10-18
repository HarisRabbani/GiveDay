package com.giveday.api;

import com.giveday.config.GiveDayProperties;
import com.giveday.dto.PageResponse;
import com.giveday.dto.PendingReviewResponse;
import com.giveday.dto.ReviewRequest;
import com.giveday.dto.ReviewResponse;
import com.giveday.dto.ReviewsPageResponse;
import com.giveday.security.CurrentUser;
import com.giveday.service.ReviewService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@Tag(name = "Reviews", description = "Volunteer and organisation reviews of a completed booking")
public class ReviewController {

    private final ReviewService reviewService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public ReviewController(ReviewService reviewService, CurrentUser currentUser,
                            GiveDayProperties properties) {
        this.reviewService = reviewService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @GetMapping("/api/opportunities/{id}/reviews")
    @Operation(summary = "Public reviews for an opportunity, with the rating breakdown")
    public ReviewsPageResponse forOpportunity(@PathVariable UUID id,
                                              @RequestParam(defaultValue = "0") int page,
                                              @RequestParam(required = false) Integer pageSize) {
        return reviewService.listForOpportunity(id, pageable(page, pageSize));
    }

    @GetMapping("/api/organisations/{id}/reviews")
    @Operation(summary = "Public reviews for an organisation, with the rating breakdown")
    public ReviewsPageResponse forOrganisation(@PathVariable UUID id,
                                               @RequestParam(defaultValue = "0") int page,
                                               @RequestParam(required = false) Integer pageSize) {
        return reviewService.listForOrganisation(id, pageable(page, pageSize));
    }

    @PostMapping("/api/reviews")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Write a review for a completed booking")
    public ReviewResponse create(@Valid @RequestBody ReviewRequest request) {
        return reviewService.create(currentUser.requireId(), request);
    }

    @GetMapping("/api/reviews/mine")
    @Operation(summary = "Reviews the caller has written")
    public PageResponse<ReviewResponse> mine(@RequestParam(defaultValue = "0") int page,
                                             @RequestParam(required = false) Integer pageSize) {
        return reviewService.listMine(currentUser.requireId(), pageable(page, pageSize));
    }

    @GetMapping("/api/reviews/pending")
    @Operation(summary = "Completed bookings the caller has not yet reviewed")
    public List<PendingReviewResponse> pending() {
        return reviewService.listPending(currentUser.requireId());
    }

    @GetMapping("/api/reviews/about-volunteer/{userId}")
    @Operation(summary = "Private reputation for a volunteer, visible to a verified organisation member")
    public PageResponse<ReviewResponse> aboutVolunteer(@PathVariable UUID userId,
                                                       @RequestParam(defaultValue = "0") int page,
                                                       @RequestParam(required = false) Integer pageSize) {
        return reviewService.listAboutVolunteer(currentUser.requireId(), userId, pageable(page, pageSize));
    }

    @DeleteMapping("/api/reviews/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete a review (its author, or a platform admin)")
    public void delete(@PathVariable UUID id) {
        reviewService.delete(currentUser.requireId(), currentUser.isPlatformAdmin(), id);
    }

    private Pageable pageable(int page, Integer pageSize) {
        int size = pageSize == null ? properties.search().defaultPageSize() : pageSize;
        int clamped = Math.max(1, Math.min(size, properties.search().maxPageSize()));
        return PageRequest.of(Math.max(0, page), clamped, Sort.unsorted());
    }
}
