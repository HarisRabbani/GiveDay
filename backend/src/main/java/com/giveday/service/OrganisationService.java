package com.giveday.service;

import com.giveday.domain.AppUser;
import com.giveday.domain.MembershipStatus;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationMember;
import com.giveday.domain.OrganisationRole;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.PlatformRole;
import com.giveday.dto.CreateOrganisationRequest;
import com.giveday.dto.OrganisationResponse;
import com.giveday.dto.OrganisationSummaryResponse;
import com.giveday.dto.PageResponse;
import com.giveday.dto.PublicOrganisationResponse;
import com.giveday.dto.UpdateOrganisationRequest;
import com.giveday.mapper.OrganisationMapper;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.security.CurrentUser;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Creating, editing and publishing organisations.
 *
 * <p>An organisation begins as a DRAFT owned by whoever created it, and only becomes
 * publicly visible once a platform administrator has verified it.
 */
@Service
public class OrganisationService {

    private final OrganisationRepository organisationRepository;
    private final OrganisationMemberRepository memberRepository;
    private final AppUserRepository userRepository;
    private final OrganisationSlugGenerator slugGenerator;
    private final OrganisationAccess access;
    private final OrganisationMapper mapper;
    private final com.giveday.repository.OrganisationImageRepository imageRepository;
    private final com.giveday.mapper.OrganisationImageMapper imageMapper;
    private final CurrentUser currentUser;
    private final Clock clock;

    public OrganisationService(OrganisationRepository organisationRepository,
                               OrganisationMemberRepository memberRepository,
                               AppUserRepository userRepository,
                               OrganisationSlugGenerator slugGenerator,
                               OrganisationAccess access,
                               OrganisationMapper mapper,
                               com.giveday.repository.OrganisationImageRepository imageRepository,
                               com.giveday.mapper.OrganisationImageMapper imageMapper,
                               CurrentUser currentUser,
                               Clock clock) {
        this.organisationRepository = organisationRepository;
        this.memberRepository = memberRepository;
        this.userRepository = userRepository;
        this.slugGenerator = slugGenerator;
        this.access = access;
        this.mapper = mapper;
        this.imageRepository = imageRepository;
        this.imageMapper = imageMapper;
        this.currentUser = currentUser;
        this.clock = clock;
    }

    /**
     * Creates a DRAFT organisation and makes the caller its first administrator.
     * The caller also gains the ORGANISATION platform role.
     */
    @Transactional
    public OrganisationResponse create(UUID userId, CreateOrganisationRequest request) {
        AppUser creator = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account"));

        Organisation organisation = new Organisation();
        organisation.setName(request.name().trim());
        organisation.setSlug(slugGenerator.generate(request.name()));
        organisation.setDescription(request.description());
        // The remaining profile fields are supplied through update before the
        // organisation is submitted for verification.
        organisation.setStatus(OrganisationStatus.DRAFT);
        organisation.setCreatedBy(creator);
        organisationRepository.save(organisation);

        OrganisationMember membership = new OrganisationMember();
        membership.setOrganisation(organisation);
        membership.setUser(creator);
        membership.setOrgRole(OrganisationRole.ADMIN);
        membership.setStatus(MembershipStatus.ACTIVE);
        memberRepository.save(membership);

        creator.getPlatformRoles().add(PlatformRole.ORGANISATION);

        return mapper.toResponse(organisation, OrganisationRole.ADMIN);
    }

    @Transactional
    public OrganisationResponse update(UUID userId, UUID organisationId, UpdateOrganisationRequest request) {
        access.requireAdmin(userId, organisationId);
        Organisation organisation = require(organisationId);

        if (organisation.getStatus() == OrganisationStatus.SUSPENDED) {
            throw ApiException.conflict("organisation.suspended",
                    "This organisation is suspended and cannot be edited");
        }

        organisation.setName(request.name().trim());
        organisation.setDescription(request.description());
        organisation.setWebsite(request.website());
        organisation.setOrganisationType(request.organisationType());
        organisation.setCharityNumber(request.charityNumber());
        organisation.setPublicEmail(request.publicEmail());
        organisation.setPublicTelephone(request.publicTelephone());
        organisation.setShowPublicEmail(request.showPublicEmail());
        organisation.setShowPublicTelephone(request.showPublicTelephone());
        organisation.setAddressLine1(request.addressLine1());
        organisation.setAddressLine2(request.addressLine2());
        organisation.setCity(request.city());
        organisation.setPostcode(request.postcode());
        organisation.setLatitude(request.latitude());
        organisation.setLongitude(request.longitude());

        return mapper.toResponse(organisation, access.roleOf(userId, organisationId).orElse(null));
    }

    /**
     * Submits the organisation for verification.
     *
     * <p>Checks up front that an administrator will actually have enough to make a
     * decision, rather than letting an empty application sit in the queue.
     */
    @Transactional
    public OrganisationResponse submitForVerification(UUID userId, UUID organisationId) {
        access.requireAdmin(userId, organisationId);
        Organisation organisation = require(organisationId);

        if (organisation.getStatus() != OrganisationStatus.DRAFT
                && organisation.getStatus() != OrganisationStatus.CHANGES_REQUESTED) {
            throw ApiException.conflict("organisation.not_submittable",
                    "This organisation cannot be submitted from its current status");
        }

        requirePresent(organisation.getDescription(), "a description");
        requireContactMethod(organisation);
        requireLocation(organisation);

        organisation.setStatus(OrganisationStatus.PENDING_VERIFICATION);
        organisation.setVerificationSubmittedAt(Instant.now(clock));
        return mapper.toResponse(organisation, OrganisationRole.ADMIN);
    }

    @Transactional(readOnly = true)
    public OrganisationResponse get(UUID userId, UUID organisationId) {
        access.requireMember(userId, organisationId);
        return mapper.toResponse(require(organisationId), access.roleOf(userId, organisationId).orElse(null));
    }

    /**
     * The public profile. Only verified organisations are visible to outsiders; a member
     * of the organisation may always see their own, whatever its status.
     */
    @Transactional(readOnly = true)
    public PublicOrganisationResponse getPublic(UUID organisationId) {
        return withGallery(requirePubliclyVisible(require(organisationId)));
    }

    @Transactional(readOnly = true)
    public PublicOrganisationResponse getPublicBySlug(String slug) {
        Organisation organisation = organisationRepository.findBySlug(slug)
                .orElseThrow(() -> ApiException.notFound("Organisation"));
        return withGallery(requirePubliclyVisible(organisation));
    }

    /**
     * Builds the public view including the gallery. Only APPROVED media is included, so an
     * image awaiting moderation never reaches a visitor.
     */
    private PublicOrganisationResponse withGallery(Organisation organisation) {
        List<com.giveday.dto.OrganisationImageResponse> images = imageRepository
                .findByOrganisationIdOrderBySortOrderAsc(organisation.getId()).stream()
                .filter(image -> image.getMedia().getModerationStatus()
                        == com.giveday.domain.MediaModerationStatus.APPROVED)
                .map(imageMapper::toResponse)
                .toList();
        return mapper.toPublicResponse(organisation, images);
    }

    @Transactional(readOnly = true)
    public List<OrganisationSummaryResponse> listMine(UUID userId) {
        return memberRepository.findByUserIdAndStatus(userId, MembershipStatus.ACTIVE).stream()
                .map(member -> mapper.toSummary(member.getOrganisation(), member.getOrgRole()))
                .toList();
    }

    /** The public directory: verified organisations only, optionally filtered by name. */
    @Transactional(readOnly = true)
    public PageResponse<PublicOrganisationResponse> directory(String query, Pageable pageable) {
        String trimmed = (query == null || query.isBlank()) ? null : query.trim();
        Page<Organisation> page = organisationRepository
                .searchByStatus(OrganisationStatus.VERIFIED, trimmed, pageable);
        return PageResponse.of(page, organisation -> mapper.toPublicResponse(organisation));
    }

    private Organisation requirePubliclyVisible(Organisation organisation) {
        if (organisation.getStatus() == OrganisationStatus.VERIFIED) {
            return organisation;
        }
        // Members and administrators may preview their own unpublished profile. Everyone
        // else is told it does not exist rather than that it exists but is unapproved.
        UUID viewer = currentUser.findId().orElse(null);
        boolean privileged = viewer != null
                && (currentUser.isPlatformAdmin() || access.isMember(viewer, organisation.getId()));
        if (!privileged) {
            throw ApiException.notFound("Organisation");
        }
        return organisation;
    }

    private Organisation require(UUID organisationId) {
        return organisationRepository.findById(organisationId)
                .orElseThrow(() -> ApiException.notFound("Organisation"));
    }

    private void requirePresent(String value, String what) {
        if (value == null || value.isBlank()) {
            throw ApiException.unprocessable("organisation.incomplete",
                    "Add " + what + " before submitting for verification");
        }
    }

    private void requireContactMethod(Organisation organisation) {
        boolean hasContact = isPresent(organisation.getPublicEmail())
                || isPresent(organisation.getPublicTelephone())
                || isPresent(organisation.getWebsite());
        if (!hasContact) {
            throw ApiException.unprocessable("organisation.incomplete",
                    "Add an email address, telephone number or website before submitting for verification");
        }
    }

    private void requireLocation(Organisation organisation) {
        if (!isPresent(organisation.getCity()) && !isPresent(organisation.getPostcode())) {
            throw ApiException.unprocessable("organisation.incomplete",
                    "Add a town or postcode before submitting for verification");
        }
    }

    private boolean isPresent(String value) {
        return value != null && !value.isBlank();
    }
}
