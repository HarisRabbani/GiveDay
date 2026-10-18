package com.giveday.mapper;

import com.giveday.domain.AppUser;
import com.giveday.domain.AvailabilityPost;
import com.giveday.dto.AvailabilityPostCardResponse;
import com.giveday.dto.AvailabilityPostResponse;
import com.giveday.dto.VolunteerSummaryDto;
import com.giveday.service.ReferenceDataService;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Turns availability post entities into API responses.
 *
 * <p>The creator is always described with {@link VolunteerSummaryDto}: id and display name
 * only. Every response produced here — owner view, organisation discovery card, or admin
 * view — is safe to hand to any of those audiences, because none of them carries the
 * creator's email or telephone.
 */
@Component
public class AvailabilityPostMapper {

    public AvailabilityPostResponse toResponse(AvailabilityPost post, List<String> skills) {
        return new AvailabilityPostResponse(
                post.getId(),
                toCreatorSummary(post.getCreator()),
                post.getPostType(),
                post.getCompanyName(),
                post.getTeamName(),
                post.getVolunteerCount(),
                post.getLocationLabel(),
                post.getPostcodeArea(),
                post.getLatitude(),
                post.getLongitude(),
                post.getTravelRadiusKm(),
                post.getAvailableFrom(),
                post.getAvailableTo(),
                java.util.Set.copyOf(post.getWeekdays()),
                post.getEarliestStartTime(),
                post.getLatestFinishTime(),
                post.getTransportNotes(),
                post.getBudgetPreference(),
                post.getEnvironmentPreference(),
                post.getPhysicalPreference(),
                post.getIntroduction(),
                post.getContactPreference(),
                post.getExpiresAt(),
                post.getActivityTypes().stream().map(ReferenceDataService::toDto).toList(),
                post.getCauseTypes().stream().map(ReferenceDataService::toDto).toList(),
                skills,
                post.getStatus(),
                post.getModerationReason(),
                post.getSubmittedAt(),
                post.getApprovedAt(),
                post.getCreatedAt(),
                post.getUpdatedAt());
    }

    public AvailabilityPostCardResponse toCard(AvailabilityPost post, List<String> skills, Double distanceKm) {
        return new AvailabilityPostCardResponse(
                post.getId(),
                toCreatorSummary(post.getCreator()),
                post.getPostType(),
                post.getCompanyName(),
                post.getTeamName(),
                post.getVolunteerCount(),
                post.getLocationLabel(),
                post.getPostcodeArea(),
                post.getLatitude(),
                post.getLongitude(),
                post.getTravelRadiusKm(),
                distanceKm,
                post.getAvailableFrom(),
                post.getAvailableTo(),
                java.util.Set.copyOf(post.getWeekdays()),
                post.getEarliestStartTime(),
                post.getLatestFinishTime(),
                post.getBudgetPreference(),
                post.getEnvironmentPreference(),
                post.getPhysicalPreference(),
                post.getIntroduction(),
                post.getContactPreference(),
                post.getActivityTypes().stream().map(ReferenceDataService::toDto).toList(),
                post.getCauseTypes().stream().map(ReferenceDataService::toDto).toList(),
                skills);
    }

    private VolunteerSummaryDto toCreatorSummary(AppUser creator) {
        return new VolunteerSummaryDto(creator.getId(), creator.getDisplayName());
    }
}
