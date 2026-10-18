package com.giveday.api;

import com.giveday.dto.OpportunitySearchResponse;
import com.giveday.dto.SavedSearchRequest;
import com.giveday.dto.SavedSearchResponse;
import com.giveday.security.CurrentUser;
import com.giveday.service.SavedSearchService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@Tag(name = "Saved searches", description = "Persisted search filters with optional email alerts")
public class SavedSearchController {

    private final SavedSearchService savedSearchService;
    private final CurrentUser currentUser;

    public SavedSearchController(SavedSearchService savedSearchService, CurrentUser currentUser) {
        this.savedSearchService = savedSearchService;
        this.currentUser = currentUser;
    }

    @GetMapping("/api/saved-searches")
    @Operation(summary = "The caller's saved searches")
    public List<SavedSearchResponse> list() {
        return savedSearchService.list(currentUser.requireId());
    }

    @PostMapping("/api/saved-searches")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Save a search")
    public SavedSearchResponse create(@Valid @RequestBody SavedSearchRequest request) {
        return savedSearchService.create(currentUser.requireId(), request);
    }

    @GetMapping("/api/saved-searches/{id}")
    @Operation(summary = "One saved search")
    public SavedSearchResponse get(@PathVariable UUID id) {
        return savedSearchService.get(currentUser.requireId(), id);
    }

    @PutMapping("/api/saved-searches/{id}")
    @Operation(summary = "Update a saved search")
    public SavedSearchResponse update(@PathVariable UUID id, @Valid @RequestBody SavedSearchRequest request) {
        return savedSearchService.update(currentUser.requireId(), id, request);
    }

    @DeleteMapping("/api/saved-searches/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete a saved search")
    public void delete(@PathVariable UUID id) {
        savedSearchService.delete(currentUser.requireId(), id);
    }

    @PostMapping("/api/saved-searches/{id}/run")
    @Operation(summary = "Run a saved search through the live search engine")
    public OpportunitySearchResponse run(@PathVariable UUID id,
                                         @RequestParam(defaultValue = "0") int page,
                                         @RequestParam(defaultValue = "0") int pageSize) {
        return savedSearchService.run(currentUser.requireId(), id, page, pageSize);
    }
}
