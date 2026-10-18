package com.giveday.service;

import com.giveday.domain.FavouriteOpportunity;
import com.giveday.domain.FavouriteOrganisation;
import com.giveday.domain.Opportunity;
import com.giveday.domain.Organisation;
import com.giveday.dto.FavouriteOpportunityResponse;
import com.giveday.dto.FavouriteOrganisationResponse;
import com.giveday.dto.PageResponse;
import com.giveday.mapper.OpportunityMapper;
import com.giveday.mapper.OrganisationMapper;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.FavouriteOpportunityRepository;
import com.giveday.repository.FavouriteOrganisationRepository;
import com.giveday.repository.OpportunityImageRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.support.ApiException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Favourited opportunities and organisations.
 *
 * <p>Adding is deliberately idempotent: a repeat request for something already
 * favourited is not an error, it just confirms the state the caller already wanted.
 */
@Service
public class FavouriteService {

    private final FavouriteOpportunityRepository favouriteOpportunityRepository;
    private final FavouriteOrganisationRepository favouriteOrganisationRepository;
    private final OpportunityRepository opportunityRepository;
    private final OrganisationRepository organisationRepository;
    private final OpportunityImageRepository imageRepository;
    private final AppUserRepository userRepository;
    private final OpportunityMapper opportunityMapper;
    private final OrganisationMapper organisationMapper;

    public FavouriteService(FavouriteOpportunityRepository favouriteOpportunityRepository,
                            FavouriteOrganisationRepository favouriteOrganisationRepository,
                            OpportunityRepository opportunityRepository,
                            OrganisationRepository organisationRepository,
                            OpportunityImageRepository imageRepository,
                            AppUserRepository userRepository,
                            OpportunityMapper opportunityMapper,
                            OrganisationMapper organisationMapper) {
        this.favouriteOpportunityRepository = favouriteOpportunityRepository;
        this.favouriteOrganisationRepository = favouriteOrganisationRepository;
        this.opportunityRepository = opportunityRepository;
        this.organisationRepository = organisationRepository;
        this.imageRepository = imageRepository;
        this.userRepository = userRepository;
        this.opportunityMapper = opportunityMapper;
        this.organisationMapper = organisationMapper;
    }

    // ------------------------------------------------------------------ opportunities

    @Transactional
    public void addOpportunity(UUID userId, UUID opportunityId) {
        if (favouriteOpportunityRepository.existsByUserIdAndOpportunityId(userId, opportunityId)) {
            return;
        }
        Opportunity opportunity = opportunityRepository.findById(opportunityId)
                .orElseThrow(() -> ApiException.notFound("Opportunity"));

        FavouriteOpportunity favourite = new FavouriteOpportunity();
        favourite.setUser(userRepository.getReferenceById(userId));
        favourite.setOpportunity(opportunity);
        try {
            favouriteOpportunityRepository.saveAndFlush(favourite);
        } catch (DataIntegrityViolationException e) {
            // A concurrent request created the same row first; either way it now exists.
        }
    }

    @Transactional
    public void removeOpportunity(UUID userId, UUID opportunityId) {
        favouriteOpportunityRepository.findByUserIdAndOpportunityId(userId, opportunityId)
                .ifPresent(favouriteOpportunityRepository::delete);
    }

    @Transactional(readOnly = true)
    public PageResponse<FavouriteOpportunityResponse> listOpportunities(UUID userId, Pageable pageable) {
        Page<FavouriteOpportunity> page = favouriteOpportunityRepository
                .findByUserIdOrderByCreatedAtDesc(userId, pageable);

        List<UUID> ids = page.getContent().stream()
                .map(favourite -> favourite.getOpportunity().getId()).toList();
        Map<UUID, UUID> primaryImages = loadPrimaryImages(ids);

        return PageResponse.of(page, favourite -> {
            Opportunity opportunity = favourite.getOpportunity();
            return new FavouriteOpportunityResponse(
                    opportunity.getId(),
                    opportunity.getTitle(),
                    opportunity.getSummary(),
                    opportunityMapper.toOrganisationSummary(opportunity.getOrganisation()),
                    primaryImages.get(opportunity.getId()),
                    opportunity.getCity(),
                    opportunity.getPostcode(),
                    opportunity.isRemote(),
                    opportunity.getRatingAverage(),
                    opportunity.getRatingCount(),
                    favourite.getCreatedAt());
        });
    }

    // ------------------------------------------------------------------ organisations

    @Transactional
    public void addOrganisation(UUID userId, UUID organisationId) {
        if (favouriteOrganisationRepository.existsByUserIdAndOrganisationId(userId, organisationId)) {
            return;
        }
        Organisation organisation = organisationRepository.findById(organisationId)
                .orElseThrow(() -> ApiException.notFound("Organisation"));

        FavouriteOrganisation favourite = new FavouriteOrganisation();
        favourite.setUser(userRepository.getReferenceById(userId));
        favourite.setOrganisation(organisation);
        try {
            favouriteOrganisationRepository.saveAndFlush(favourite);
        } catch (DataIntegrityViolationException e) {
            // A concurrent request created the same row first; either way it now exists.
        }
    }

    @Transactional
    public void removeOrganisation(UUID userId, UUID organisationId) {
        favouriteOrganisationRepository.findByUserIdAndOrganisationId(userId, organisationId)
                .ifPresent(favouriteOrganisationRepository::delete);
    }

    @Transactional(readOnly = true)
    public PageResponse<FavouriteOrganisationResponse> listOrganisations(UUID userId, Pageable pageable) {
        Page<FavouriteOrganisation> page = favouriteOrganisationRepository.findByUserId(userId, pageable);
        return PageResponse.of(page, favourite -> new FavouriteOrganisationResponse(
                organisationMapper.toPublicResponse(favourite.getOrganisation()),
                favourite.getCreatedAt()));
    }

    // ------------------------------------------------------------------ internals

    private Map<UUID, UUID> loadPrimaryImages(List<UUID> opportunityIds) {
        Map<UUID, UUID> result = new HashMap<>();
        if (opportunityIds.isEmpty()) {
            return result;
        }
        // findCardImages orders primary first, so the first hit per opportunity wins.
        imageRepository.findCardImages(opportunityIds)
                .forEach(image -> result.putIfAbsent(image.getOpportunity().getId(), image.getMedia().getId()));
        return result;
    }
}
