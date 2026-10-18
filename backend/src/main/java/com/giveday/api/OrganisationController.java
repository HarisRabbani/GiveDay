package com.giveday.api;

import com.giveday.config.GiveDayProperties;
import com.giveday.dto.CreateOrganisationRequest;
import com.giveday.dto.InviteMemberRequest;
import com.giveday.dto.OrganisationMemberResponse;
import com.giveday.dto.OrganisationResponse;
import com.giveday.dto.OrganisationSummaryResponse;
import com.giveday.dto.PageResponse;
import com.giveday.dto.PublicOrganisationResponse;
import com.giveday.dto.UpdateMemberRequest;
import com.giveday.dto.UpdateOrganisationRequest;
import com.giveday.security.CurrentUser;
import com.giveday.service.OrganisationMemberService;
import com.giveday.service.OrganisationService;
import com.giveday.service.VolunteerContactService;
import com.giveday.dto.AttachOrganisationImageRequest;
import com.giveday.dto.OrganisationImageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/organisations")
@Tag(name = "Organisations", description = "Organisation profiles, verification and membership")
public class OrganisationController {

    private final OrganisationService organisationService;
    private final OrganisationMemberService memberService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;
    private final VolunteerContactService volunteerContactService;
    private final com.giveday.service.MediaService mediaService;

    public OrganisationController(OrganisationService organisationService,
                                  OrganisationMemberService memberService,
                                  CurrentUser currentUser,
                                  GiveDayProperties properties,
                                  VolunteerContactService volunteerContactService,
                                  com.giveday.service.MediaService mediaService) {
        this.organisationService = organisationService;
        this.memberService = memberService;
        this.currentUser = currentUser;
        this.properties = properties;
        this.volunteerContactService = volunteerContactService;
        this.mediaService = mediaService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create an organisation")
    public OrganisationResponse create(@Valid @RequestBody CreateOrganisationRequest request) {
        return organisationService.create(currentUser.requireId(), request);
    }

    @GetMapping("/mine")
    @Operation(summary = "Organisations the caller belongs to")
    public List<OrganisationSummaryResponse> mine() {
        return organisationService.listMine(currentUser.requireId());
    }

    @GetMapping
    @Operation(summary = "Public directory of verified organisations")
    public PageResponse<PublicOrganisationResponse> directory(
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return organisationService.directory(q, pageable(page, pageSize, Sort.by("name")));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Full organisation detail, for its members")
    public OrganisationResponse get(@PathVariable UUID id) {
        return organisationService.get(currentUser.requireId(), id);
    }

    @PutMapping("/{id}")
    @Operation(summary = "Update an organisation")
    public OrganisationResponse update(@PathVariable UUID id,
                                       @Valid @RequestBody UpdateOrganisationRequest request) {
        return organisationService.update(currentUser.requireId(), id, request);
    }

    @GetMapping("/{id}/public")
    @Operation(summary = "Public organisation profile")
    public PublicOrganisationResponse getPublic(@PathVariable UUID id) {
        return organisationService.getPublic(id);
    }

    @GetMapping("/slug/{slug}")
    @Operation(summary = "Public organisation profile by slug")
    public PublicOrganisationResponse getPublicBySlug(@PathVariable String slug) {
        return organisationService.getPublicBySlug(slug);
    }

    @PostMapping("/{id}/submit-verification")
    @Operation(summary = "Submit an organisation for verification")
    public OrganisationResponse submitForVerification(@PathVariable UUID id) {
        return organisationService.submitForVerification(currentUser.requireId(), id);
    }

    @GetMapping("/{id}/images")
    @Operation(summary = "Images on an organisation's profile")
    public List<OrganisationImageResponse> images(@PathVariable UUID id) {
        return mediaService.listOrganisationImages(id);
    }

    @PostMapping("/{id}/images")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Attach an uploaded image to an organisation's profile")
    public OrganisationImageResponse attachImage(@PathVariable UUID id,
                                                 @Valid @RequestBody AttachOrganisationImageRequest request) {
        return mediaService.attachToOrganisation(currentUser.requireId(), id, request);
    }

    @DeleteMapping("/{id}/images/{imageId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Remove an image from an organisation's profile")
    public void detachImage(@PathVariable UUID id, @PathVariable UUID imageId) {
        mediaService.detachFromOrganisation(currentUser.requireId(), id, imageId);
    }

    @GetMapping("/{id}/volunteers/{volunteerId}/contact")
    @Operation(summary = "A volunteer's contact email, if they accepted an invitation "
            + "from this organisation and chose to share it")
    public VolunteerContactService.VolunteerContactResponse volunteerContact(
            @PathVariable UUID id, @PathVariable UUID volunteerId) {
        return volunteerContactService.forOrganisation(currentUser.requireId(), id, volunteerId);
    }

    @GetMapping("/{id}/members")
    @Operation(summary = "List organisation members")
    public PageResponse<OrganisationMemberResponse> members(
            @PathVariable UUID id,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return memberService.list(currentUser.requireId(), id,
                pageable(page, pageSize, Sort.by(Sort.Direction.ASC, "createdAt")));
    }

    @PostMapping("/{id}/members")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Add an existing GiveDay account to the organisation")
    public OrganisationMemberResponse inviteMember(@PathVariable UUID id,
                                                   @Valid @RequestBody InviteMemberRequest request) {
        return memberService.invite(currentUser.requireId(), id, request);
    }

    @PatchMapping("/{id}/members/{memberId}")
    @Operation(summary = "Change a member's role or status")
    public OrganisationMemberResponse updateMember(@PathVariable UUID id,
                                                   @PathVariable UUID memberId,
                                                   @Valid @RequestBody UpdateMemberRequest request) {
        return memberService.update(currentUser.requireId(), id, memberId, request);
    }

    @DeleteMapping("/{id}/members/{memberId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Remove a member from the organisation")
    public void removeMember(@PathVariable UUID id, @PathVariable UUID memberId) {
        memberService.remove(currentUser.requireId(), id, memberId);
    }

    /** Clamps the requested page size to the configured maximum. */
    private Pageable pageable(int page, Integer pageSize, Sort sort) {
        int size = pageSize == null ? properties.search().defaultPageSize() : pageSize;
        int clamped = Math.max(1, Math.min(size, properties.search().maxPageSize()));
        return PageRequest.of(Math.max(0, page), clamped, sort);
    }
}
