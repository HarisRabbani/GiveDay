package com.giveday.api;

import com.giveday.config.GiveDayProperties;
import com.giveday.dto.FavouriteOpportunityResponse;
import com.giveday.dto.FavouriteOrganisationResponse;
import com.giveday.dto.PageResponse;
import com.giveday.security.CurrentUser;
import com.giveday.service.FavouriteService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@Tag(name = "Favourites", description = "Saved opportunities and organisations")
public class FavouriteController {

    private final FavouriteService favouriteService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public FavouriteController(FavouriteService favouriteService, CurrentUser currentUser,
                               GiveDayProperties properties) {
        this.favouriteService = favouriteService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @GetMapping("/api/favourites/opportunities")
    @Operation(summary = "The caller's favourited opportunities")
    public PageResponse<FavouriteOpportunityResponse> opportunities(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return favouriteService.listOpportunities(currentUser.requireId(), pageable(page, pageSize));
    }

    @PostMapping("/api/favourites/opportunities/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Favourite an opportunity (idempotent)")
    public void favouriteOpportunity(@PathVariable UUID id) {
        favouriteService.addOpportunity(currentUser.requireId(), id);
    }

    @DeleteMapping("/api/favourites/opportunities/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Unfavourite an opportunity")
    public void unfavouriteOpportunity(@PathVariable UUID id) {
        favouriteService.removeOpportunity(currentUser.requireId(), id);
    }

    @GetMapping("/api/favourites/organisations")
    @Operation(summary = "The caller's favourited organisations")
    public PageResponse<FavouriteOrganisationResponse> organisations(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return favouriteService.listOrganisations(currentUser.requireId(), pageable(page, pageSize));
    }

    @PostMapping("/api/favourites/organisations/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Favourite an organisation (idempotent)")
    public void favouriteOrganisation(@PathVariable UUID id) {
        favouriteService.addOrganisation(currentUser.requireId(), id);
    }

    @DeleteMapping("/api/favourites/organisations/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Unfavourite an organisation")
    public void unfavouriteOrganisation(@PathVariable UUID id) {
        favouriteService.removeOrganisation(currentUser.requireId(), id);
    }

    private Pageable pageable(int page, Integer pageSize) {
        int size = pageSize == null ? properties.search().defaultPageSize() : pageSize;
        int clamped = Math.max(1, Math.min(size, properties.search().maxPageSize()));
        return PageRequest.of(Math.max(0, page), clamped, Sort.unsorted());
    }
}
