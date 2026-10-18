package com.giveday.api;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.AvailabilityPostType;
import com.giveday.domain.BudgetPreference;
import com.giveday.domain.EnvironmentPreference;
import com.giveday.domain.PhysicalPreference;
import com.giveday.dto.AvailabilityPostRequest;
import com.giveday.dto.AvailabilityPostResponse;
import com.giveday.dto.AvailabilityPostSearchResponse;
import com.giveday.dto.PageResponse;
import com.giveday.search.AvailabilityPostSearchCriteria;
import com.giveday.search.AvailabilityPostSearchService;
import com.giveday.security.CurrentUser;
import com.giveday.service.AvailabilityPostService;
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

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Volunteer availability posts: the reverse side of the marketplace.
 *
 * <p>Discovery is restricted to members of verified organisations, and never exposes the
 * creator's email address or telephone number.
 */
@RestController
@RequestMapping("/api/availability-posts")
@Tag(name = "Availability posts", description = "Volunteers publishing when and where they can help")
public class AvailabilityPostController {

    private final AvailabilityPostService postService;
    private final AvailabilityPostSearchService searchService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public AvailabilityPostController(AvailabilityPostService postService,
                                      AvailabilityPostSearchService searchService,
                                      CurrentUser currentUser,
                                      GiveDayProperties properties) {
        this.postService = postService;
        this.searchService = searchService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @GetMapping("/mine")
    @Operation(summary = "The caller's availability posts")
    public PageResponse<AvailabilityPostResponse> mine(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return postService.listMine(currentUser.requireId(), pageable(page, pageSize));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Publish availability")
    public AvailabilityPostResponse create(@Valid @RequestBody AvailabilityPostRequest request) {
        return postService.create(currentUser.requireId(), request);
    }

    @GetMapping("/{id}")
    @Operation(summary = "One availability post")
    public AvailabilityPostResponse get(@PathVariable UUID id) {
        return postService.get(currentUser.requireId(), id);
    }

    @PutMapping("/{id}")
    @Operation(summary = "Update an availability post")
    public AvailabilityPostResponse update(@PathVariable UUID id,
                                           @Valid @RequestBody AvailabilityPostRequest request) {
        return postService.update(currentUser.requireId(), id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Archive an availability post")
    public void archive(@PathVariable UUID id) {
        postService.archive(currentUser.requireId(), id);
    }

    @PostMapping("/{id}/submit")
    @Operation(summary = "Submit an availability post for approval")
    public AvailabilityPostResponse submit(@PathVariable UUID id) {
        return postService.submit(currentUser.requireId(), id);
    }

    @PostMapping("/{id}/archive")
    @Operation(summary = "Archive an availability post")
    public AvailabilityPostResponse archiveExplicit(@PathVariable UUID id) {
        return postService.archive(currentUser.requireId(), id);
    }

    @GetMapping("/search")
    @Operation(summary = "Discover volunteers who have published availability")
    public AvailabilityPostSearchResponse search(
            @RequestParam UUID organisationId,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String location,
            @RequestParam(required = false) BigDecimal lat,
            @RequestParam(required = false) BigDecimal lng,
            @RequestParam(required = false) Integer radiusKm,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateTo,
            @RequestParam(required = false) List<Integer> weekdays,
            @RequestParam(required = false) Integer minVolunteers,
            @RequestParam(required = false) Integer maxVolunteers,
            @RequestParam(required = false) List<UUID> activityTypeIds,
            @RequestParam(required = false) List<UUID> causeTypeIds,
            @RequestParam(required = false) List<String> skills,
            @RequestParam(required = false) BudgetPreference budgetPreference,
            @RequestParam(required = false) EnvironmentPreference environmentPreference,
            @RequestParam(required = false) PhysicalPreference physicalPreference,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.TIME) LocalTime earliestStartBefore,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.TIME) LocalTime latestFinishAfter,
            @RequestParam(required = false) AvailabilityPostType postType,
            @RequestParam(required = false) AvailabilityPostSearchCriteria.SortOrder sort,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "0") int pageSize) {

        AvailabilityPostSearchCriteria criteria = new AvailabilityPostSearchCriteria(
                q, location, lat, lng, radiusKm, dateFrom, dateTo, toSet(weekdays),
                minVolunteers, maxVolunteers, toSet(activityTypeIds), toSet(causeTypeIds), skills,
                budgetPreference, environmentPreference, physicalPreference,
                earliestStartBefore, latestFinishAfter, postType, sort);

        return searchService.search(currentUser.requireId(), organisationId, criteria, page, pageSize);
    }

    private <T> Set<T> toSet(List<T> values) {
        return values == null || values.isEmpty() ? null : new LinkedHashSet<>(values);
    }

    private Pageable pageable(int page, Integer pageSize) {
        int size = pageSize == null ? properties.search().defaultPageSize() : pageSize;
        int clamped = Math.max(1, Math.min(size, properties.search().maxPageSize()));
        return PageRequest.of(Math.max(0, page), clamped, Sort.unsorted());
    }
}
