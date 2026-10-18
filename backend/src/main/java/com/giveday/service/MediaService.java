package com.giveday.service;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.AppUser;
import com.giveday.domain.MediaAsset;
import com.giveday.domain.MediaModerationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunityImage;
import com.giveday.dto.AttachOpportunityImageRequest;
import com.giveday.dto.MediaResponse;
import com.giveday.dto.OpportunityImageResponse;
import com.giveday.mapper.OpportunityMapper;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.MediaAssetRepository;
import com.giveday.repository.OpportunityImageRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.security.CurrentUser;
import com.giveday.storage.ImageProcessor;
import com.giveday.storage.MediaStorage;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationImage;
import com.giveday.dto.AttachOrganisationImageRequest;
import com.giveday.dto.OrganisationImageResponse;
import com.giveday.mapper.OrganisationImageMapper;
import com.giveday.repository.OrganisationImageRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.support.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.UUID;

/**
 * Uploading, serving and attaching images.
 *
 * <p>Uploads are validated by content rather than filename, re-encoded to strip metadata,
 * and held as PENDING_APPROVAL until an administrator approves them. Serving is gated on
 * that approval for everyone except the uploader, the owning organisation and platform
 * administrators.
 */
@Service
public class MediaService {

    /**
     * The thumbnail is stored beside the full image under the same random key with a
     * suffix inserted before the extension, so no extra column is needed to find it.
     */
    private static final String THUMBNAIL_SUFFIX = "-thumb";

    private final MediaAssetRepository mediaRepository;
    private final OrganisationImageRepository organisationImageRepository;
    private final OrganisationRepository organisationRepository;
    private final OrganisationImageMapper organisationImageMapper;
    private final OpportunityRepository opportunityRepository;
    private final OpportunityImageRepository opportunityImageRepository;
    private final AppUserRepository userRepository;
    private final MediaStorage storage;
    private final ImageProcessor imageProcessor;
    private final OrganisationAccess access;
    private final OpportunityMapper mapper;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public MediaService(MediaAssetRepository mediaRepository,
                        OrganisationImageRepository organisationImageRepository,
                        OrganisationRepository organisationRepository,
                        OrganisationImageMapper organisationImageMapper,
                        OpportunityRepository opportunityRepository,
                        OpportunityImageRepository opportunityImageRepository,
                        AppUserRepository userRepository,
                        MediaStorage storage,
                        ImageProcessor imageProcessor,
                        OrganisationAccess access,
                        OpportunityMapper mapper,
                        CurrentUser currentUser,
                        GiveDayProperties properties) {
        this.mediaRepository = mediaRepository;
        this.organisationImageRepository = organisationImageRepository;
        this.organisationRepository = organisationRepository;
        this.organisationImageMapper = organisationImageMapper;
        this.opportunityRepository = opportunityRepository;
        this.opportunityImageRepository = opportunityImageRepository;
        this.userRepository = userRepository;
        this.storage = storage;
        this.imageProcessor = imageProcessor;
        this.access = access;
        this.mapper = mapper;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    /** The bytes of a stored image, along with the content type to serve it as. */
    public record StoredImage(InputStream content, String contentType, long sizeBytes) {
    }

    @Transactional
    public MediaResponse upload(UUID userId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw ApiException.badRequest("media.empty", "Choose a file to upload");
        }
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw ApiException.badRequest("media.unreadable", "That file could not be read");
        }

        ImageProcessor.ProcessedImage processed = imageProcessor.process(bytes);

        // The full image gets a generated key; the thumbnail is written beside it under a
        // key derived from that one, so it can be found again without an extra column.
        String key = storage.store(processed.content(), processed.extension());
        storage.storeAt(thumbnailKey(key), processed.thumbnail());

        AppUser uploader = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account"));

        MediaAsset asset = new MediaAsset();
        asset.setStorageKey(key);
        asset.setOriginalFilename(safeOriginalName(file.getOriginalFilename()));
        asset.setContentType(processed.contentType());
        asset.setSizeBytes(processed.content().length);
        asset.setWidth(processed.width());
        asset.setHeight(processed.height());
        asset.setModerationStatus(MediaModerationStatus.PENDING_APPROVAL);
        asset.setUploadedBy(uploader);
        mediaRepository.save(asset);

        return toResponse(asset);
    }

    @Transactional(readOnly = true)
    public StoredImage read(UUID mediaId, boolean thumbnail) {
        MediaAsset asset = mediaRepository.findById(mediaId)
                .orElseThrow(() -> ApiException.notFound("Image"));

        if (asset.getModerationStatus() != MediaModerationStatus.APPROVED && !mayPreview(asset)) {
            // Pending or rejected media is invisible to everyone else.
            throw ApiException.notFound("Image");
        }

        String key = thumbnail ? thumbnailKey(asset.getStorageKey()) : asset.getStorageKey();
        InputStream content = storage.read(key)
                // A missing thumbnail falls back to the full image rather than 404ing.
                .or(() -> thumbnail ? storage.read(asset.getStorageKey()) : java.util.Optional.empty())
                .orElseThrow(() -> ApiException.notFound("Image"));

        long size = storage.size(key).orElse(asset.getSizeBytes());
        return new StoredImage(content, asset.getContentType(), size);
    }

    @Transactional
    public void delete(UUID userId, UUID mediaId) {
        MediaAsset asset = mediaRepository.findById(mediaId)
                .orElseThrow(() -> ApiException.notFound("Image"));
        if (!mayPreview(asset)) {
            throw ApiException.forbidden("You cannot delete this image");
        }
        storage.delete(thumbnailKey(asset.getStorageKey()));
        storage.delete(asset.getStorageKey());
        mediaRepository.delete(asset);
    }

    // ------------------------------------------------------------------ attaching

    @Transactional(readOnly = true)
    public List<OpportunityImageResponse> listOpportunityImages(UUID opportunityId) {
        return opportunityImageRepository.findByOpportunityIdOrderBySortOrderAsc(opportunityId).stream()
                .map(mapper::toImageResponse)
                .toList();
    }

    @Transactional
    public OpportunityImageResponse attachToOpportunity(UUID userId, UUID opportunityId,
                                                        AttachOpportunityImageRequest request) {
        Opportunity opportunity = opportunityRepository.findById(opportunityId)
                .orElseThrow(() -> ApiException.notFound("Opportunity"));
        access.requireMember(userId, opportunity.getOrganisation().getId());

        long existing = opportunityImageRepository.countByOpportunityId(opportunityId);
        if (existing >= properties.storage().maxImagesPerEntity()) {
            throw ApiException.conflict("media.too_many",
                    "An opportunity can have at most " + properties.storage().maxImagesPerEntity()
                            + " images");
        }
        if (opportunityImageRepository.findByOpportunityIdAndMediaId(opportunityId, request.mediaId())
                .isPresent()) {
            throw ApiException.conflict("media.already_attached",
                    "That image is already attached to this opportunity");
        }

        MediaAsset asset = mediaRepository.findById(request.mediaId())
                .orElseThrow(() -> ApiException.notFound("Image"));

        OpportunityImage image = new OpportunityImage();
        image.setOpportunity(opportunity);
        image.setMedia(asset);
        image.setCaption(request.caption());
        image.setSortOrder((int) existing);
        image.setPrimaryImage(request.primaryImage() || existing == 0);
        if (image.isPrimaryImage()) {
            clearOtherPrimaries(opportunityId, null);
        }
        opportunityImageRepository.save(image);
        return mapper.toImageResponse(image);
    }

    @Transactional
    public void detachFromOpportunity(UUID userId, UUID opportunityId, UUID imageId) {
        OpportunityImage image = opportunityImageRepository.findById(imageId)
                .orElseThrow(() -> ApiException.notFound("Image"));
        if (!image.getOpportunity().getId().equals(opportunityId)) {
            throw ApiException.notFound("Image");
        }
        access.requireMember(userId, image.getOpportunity().getOrganisation().getId());
        opportunityImageRepository.delete(image);
    }

    @Transactional
    public OpportunityImageResponse makePrimary(UUID userId, UUID opportunityId, UUID imageId) {
        OpportunityImage image = opportunityImageRepository.findById(imageId)
                .orElseThrow(() -> ApiException.notFound("Image"));
        if (!image.getOpportunity().getId().equals(opportunityId)) {
            throw ApiException.notFound("Image");
        }
        access.requireMember(userId, image.getOpportunity().getOrganisation().getId());

        clearOtherPrimaries(opportunityId, imageId);
        image.setPrimaryImage(true);
        return mapper.toImageResponse(image);
    }

    // ------------------------------------------------------------------ organisation images

    @Transactional(readOnly = true)
    public List<OrganisationImageResponse> listOrganisationImages(UUID organisationId) {
        return organisationImageRepository.findByOrganisationIdOrderBySortOrderAsc(organisationId).stream()
                .map(organisationImageMapper::toResponse)
                .toList();
    }

    /**
     * Attaches an already-uploaded image to an organisation's profile.
     *
     * <p>Two steps, exactly as for opportunity images: the bytes arrive through
     * {@link #upload}, which is where the content sniffing, size and dimension caps and the
     * re-encode that strips metadata all live, and this then records what the image is for.
     * Splitting them means every upload passes the same checks regardless of what it is
     * eventually attached to, and the asset carries its own moderation status, so a new
     * profile picture reaches the media queue before the public sees it.
     */
    @Transactional
    public OrganisationImageResponse attachToOrganisation(UUID userId, UUID organisationId,
                                                          AttachOrganisationImageRequest request) {
        Organisation organisation = organisationRepository.findById(organisationId)
                .orElseThrow(() -> ApiException.notFound("Organisation"));
        access.requireMember(userId, organisation.getId());

        long existing = organisationImageRepository
                .findByOrganisationIdOrderBySortOrderAsc(organisationId).size();
        if (existing >= properties.storage().maxImagesPerEntity()) {
            throw ApiException.conflict("media.too_many",
                    "An organisation can have at most " + properties.storage().maxImagesPerEntity()
                            + " images");
        }
        if (organisationImageRepository.existsByOrganisationIdAndMediaId(organisationId, request.mediaId())) {
            throw ApiException.conflict("media.already_attached",
                    "That image is already on this organisation's profile");
        }

        MediaAsset asset = mediaRepository.findById(request.mediaId())
                .orElseThrow(() -> ApiException.notFound("Image"));

        OrganisationImage image = new OrganisationImage();
        image.setOrganisation(organisation);
        image.setMedia(asset);
        image.setCaption(request.caption());
        image.setSortOrder((int) existing);
        organisationImageRepository.save(image);

        return organisationImageMapper.toResponse(image);
    }

    @Transactional
    public void detachFromOrganisation(UUID userId, UUID organisationId, UUID imageId) {
        OrganisationImage image = organisationImageRepository
                .findByIdAndOrganisationId(imageId, organisationId)
                .orElseThrow(() -> ApiException.notFound("Image"));
        access.requireMember(userId, image.getOrganisation().getId());
        organisationImageRepository.delete(image);
    }

    // ------------------------------------------------------------------ internals

    private void clearOtherPrimaries(UUID opportunityId, UUID keepId) {
        opportunityImageRepository.findByOpportunityIdOrderBySortOrderAsc(opportunityId).stream()
                .filter(other -> keepId == null || !other.getId().equals(keepId))
                .forEach(other -> other.setPrimaryImage(false));
    }

    /**
     * Anyone may see approved media. Before approval it is visible only to the person who
     * uploaded it, members of the organisation it belongs to, and platform administrators.
     */
    private boolean mayPreview(MediaAsset asset) {
        UUID viewer = currentUser.findId().orElse(null);
        if (viewer == null) {
            return false;
        }
        if (currentUser.isPlatformAdmin()) {
            return true;
        }
        if (asset.getUploadedBy() != null && asset.getUploadedBy().getId().equals(viewer)) {
            return true;
        }
        // Otherwise the viewer must belong to an organisation this media is attached to.
        return opportunityImageRepository.findOwningOrganisationIds(asset.getId()).stream()
                .anyMatch(organisationId -> access.isMember(viewer, organisationId));
    }

    static String thumbnailKey(String storageKey) {
        int dot = storageKey.lastIndexOf('.');
        if (dot < 0) {
            return storageKey + THUMBNAIL_SUFFIX;
        }
        return storageKey.substring(0, dot) + THUMBNAIL_SUFFIX + storageKey.substring(dot);
    }

    private String safeOriginalName(String name) {
        if (name == null || name.isBlank()) {
            return null;
        }
        // Kept only for display; never used as a path. Strip anything path-like.
        String stripped = name.replaceAll("[\\\\/]", "_");
        return stripped.length() > 255 ? stripped.substring(0, 255) : stripped;
    }

    public MediaResponse toResponse(MediaAsset asset) {
        return new MediaResponse(
                asset.getId(),
                asset.getContentType(),
                asset.getSizeBytes(),
                asset.getWidth(),
                asset.getHeight(),
                asset.getModerationStatus(),
                "/api/media/" + asset.getId() + "/file",
                "/api/media/" + asset.getId() + "/thumbnail",
                asset.getCreatedAt());
    }
}
