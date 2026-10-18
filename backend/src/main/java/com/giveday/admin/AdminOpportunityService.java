package com.giveday.admin;

import com.giveday.domain.ModerationActionType;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.dto.AdminOpportunityResponse;
import com.giveday.dto.AdminOrganisationRefResponse;
import com.giveday.dto.PageResponse;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.service.OpportunityService;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * The admin opportunity queue and its decisions.
 *
 * <p>Reads live here; the actual state transition is
 * {@link OpportunityService#applyModerationDecision}, which already carries the opportunity
 * lifecycle rules (publishing timestamps, freshness, notifying the organisation).
 */
@Service
public class AdminOpportunityService {

    private final OpportunityRepository opportunityRepository;
    private final OpportunitySlotRepository slotRepository;
    private final OpportunityService opportunityService;

    public AdminOpportunityService(OpportunityRepository opportunityRepository,
                                   OpportunitySlotRepository slotRepository,
                                   OpportunityService opportunityService) {
        this.opportunityRepository = opportunityRepository;
        this.slotRepository = slotRepository;
        this.opportunityService = opportunityService;
    }

    @Transactional(readOnly = true)
    public PageResponse<AdminOpportunityResponse> search(ModerationStatus status, String q, Pageable pageable) {
        String trimmed = (q == null || q.isBlank()) ? null : q.trim();
        ModerationStatus effective = status == null ? ModerationStatus.PENDING_APPROVAL : status;
        Page<Opportunity> page = opportunityRepository.searchByStatus(effective, trimmed, pageable);
        return PageResponse.of(page, this::toResponse);
    }

    @Transactional(readOnly = true)
    public AdminOpportunityResponse get(UUID opportunityId) {
        return toResponse(require(opportunityId));
    }

    @Transactional
    public AdminOpportunityResponse decide(UUID adminUserId, UUID opportunityId,
                                           ModerationActionType action, String reason) {
        ModerationReasonPolicy.require(action, reason);
        opportunityService.applyModerationDecision(adminUserId, opportunityId, action, reason);
        return toResponse(require(opportunityId));
    }

    private AdminOpportunityResponse toResponse(Opportunity opportunity) {
        AdminOrganisationRefResponse organisation = new AdminOrganisationRefResponse(
                opportunity.getOrganisation().getId(),
                opportunity.getOrganisation().getName(),
                opportunity.getOrganisation().getStatus());

        return new AdminOpportunityResponse(
                opportunity.getId(),
                opportunity.getTitle(),
                opportunity.getSummary(),
                organisation,
                opportunity.getVenueName(),
                opportunity.getCity(),
                opportunity.getPostcode(),
                opportunity.getLatitude(),
                opportunity.getLongitude(),
                opportunity.isRemote(),
                opportunity.getCostType(),
                opportunity.getCostAmount(),
                opportunity.getCostDescription(),
                opportunity.getMinGroupSize(),
                opportunity.getMaxGroupSize(),
                opportunity.getActivityTypes().stream().map(type -> type.getLabel()).sorted().toList(),
                opportunity.getCauseTypes().stream().map(type -> type.getLabel()).sorted().toList(),
                slotRepository.countByOpportunityId(opportunity.getId()),
                opportunity.getModerationStatus(),
                opportunity.getModerationReason(),
                opportunity.getSubmittedAt(),
                opportunity.getPublishedAt(),
                opportunity.getArchivedAt(),
                opportunity.getCreatedAt());
    }

    private Opportunity require(UUID opportunityId) {
        return opportunityRepository.findDetailById(opportunityId)
                .orElseThrow(() -> ApiException.notFound("Opportunity"));
    }
}
