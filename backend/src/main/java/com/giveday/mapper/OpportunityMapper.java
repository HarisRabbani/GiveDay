package com.giveday.mapper;

import com.giveday.domain.MediaModerationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunityImage;
import com.giveday.domain.OpportunitySkill;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.SlotStatus;
import com.giveday.dto.OpportunityDetailResponse;
import com.giveday.dto.OpportunityImageResponse;
import com.giveday.dto.OpportunitySlotResponse;
import com.giveday.dto.OrganisationSummaryDto;
import com.giveday.service.ReferenceDataService;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/**
 * Turns opportunity entities into API responses.
 *
 * <p>The public view is deliberately narrower than the owner view: unapproved images are
 * hidden, and the organisation's email and telephone appear only where the organisation
 * has explicitly chosen to publish them.
 */
@Component
public class OpportunityMapper {

    public OrganisationSummaryDto toOrganisationSummary(Organisation organisation) {
        return new OrganisationSummaryDto(
                organisation.getId(),
                organisation.getName(),
                organisation.getSlug(),
                organisation.getStatus() == OrganisationStatus.VERIFIED,
                organisation.getLogoMedia() == null ? null : organisation.getLogoMedia().getId(),
                organisation.getRatingAverage(),
                organisation.getRatingCount());
    }

    /**
     * @param privileged true for a member of the owning organisation or a platform admin,
     *                   who may see unapproved images and the full contact details.
     */
    public OpportunityDetailResponse toDetail(Opportunity opportunity,
                                              List<OpportunitySkill> skills,
                                              List<OpportunityImage> images,
                                              List<OpportunitySlotResponse> upcomingSlots,
                                              int upcomingSlotCount,
                                              boolean favourited,
                                              boolean privileged) {
        Organisation organisation = opportunity.getOrganisation();

        List<OpportunityImageResponse> visibleImages = images.stream()
                .filter(image -> privileged
                        || image.getMedia().getModerationStatus() == MediaModerationStatus.APPROVED)
                .sorted(Comparator.comparing(OpportunityImage::isPrimaryImage).reversed()
                        .thenComparing(OpportunityImage::getSortOrder))
                .map(this::toImageResponse)
                .toList();

        UUID primaryImageMediaId = visibleImages.isEmpty() ? null : visibleImages.get(0).mediaId();

        boolean showEmail = organisation.isShowPublicEmail() || privileged;
        boolean showTelephone = organisation.isShowPublicTelephone() || privileged;

        return new OpportunityDetailResponse(
                opportunity.getId(),
                toOrganisationSummary(organisation),
                opportunity.getTitle(),
                opportunity.getSummary(),
                opportunity.getDescription(),
                opportunity.getWhatYouWillDo(),
                opportunity.getImpactDescription(),

                opportunity.getActivityTypes().stream().map(ReferenceDataService::toDto).toList(),
                opportunity.getCauseTypes().stream().map(ReferenceDataService::toDto).toList(),
                skills.stream().filter(OpportunitySkill::isRequired).map(OpportunitySkill::getSkill).toList(),
                skills.stream().filter(skill -> !skill.isRequired()).map(OpportunitySkill::getSkill).toList(),

                opportunity.isCorporateFriendly(),
                opportunity.getScheduleType(),
                opportunity.getEnvironment(),
                ReferenceDataService.toDto(opportunity.getPhysicalLevel()),

                opportunity.getMinimumAge(),
                opportunity.isUnder18WithAdult(),
                opportunity.isDbsRequired(),
                opportunity.isTrainingRequired(),
                opportunity.getTrainingDetails(),
                opportunity.getEquipmentProvided(),
                opportunity.getWhatToBring(),
                opportunity.getWhatWeProvide(),
                opportunity.getRefreshmentsInfo(),
                opportunity.getToiletsInfo(),

                opportunity.getAccessibilityInfo(),
                opportunity.isWheelchairAccessible(),
                opportunity.getParkingInfo(),
                opportunity.isParkingAvailable(),
                opportunity.getPublicTransportInfo(),
                opportunity.isPublicTransportNearby(),
                opportunity.isWeatherDependent(),

                opportunity.getExpensesInfo(),
                opportunity.isExpensesCovered(),
                opportunity.getCostType(),
                opportunity.getCostAmount(),
                opportunity.getCostDescription(),

                opportunity.getMinGroupSize(),
                opportunity.getMaxGroupSize(),
                opportunity.getMinNoticeDays(),
                opportunity.isContactViaPlatform(),
                showEmail ? organisation.getPublicEmail() : null,
                showTelephone ? organisation.getPublicTelephone() : null,

                opportunity.getVenueName(),
                opportunity.getAddressLine1(),
                opportunity.getAddressLine2(),
                opportunity.getCity(),
                opportunity.getPostcode(),
                opportunity.getLatitude(),
                opportunity.getLongitude(),
                opportunity.isRemote(),

                visibleImages,
                primaryImageMediaId,
                upcomingSlots,
                upcomingSlotCount,

                opportunity.getRatingAverage(),
                opportunity.getRatingCount(),
                favourited,

                opportunity.getModerationStatus(),
                privileged ? opportunity.getModerationReason() : null,
                opportunity.getLastAvailabilityConfirmedAt(),
                opportunity.getPublishedAt(),
                opportunity.getArchivedAt(),
                opportunity.getCreatedAt(),
                opportunity.getUpdatedAt());
    }

    public OpportunityImageResponse toImageResponse(OpportunityImage image) {
        return new OpportunityImageResponse(
                image.getId(),
                image.getMedia().getId(),
                image.getCaption(),
                image.getSortOrder(),
                image.isPrimaryImage(),
                image.getMedia().getModerationStatus());
    }

    /**
     * @param bookedCount capacity already consumed by accepted bookings on this slot
     * @param today       used to decide whether the slot is still bookable
     */
    public OpportunitySlotResponse toSlotResponse(OpportunitySlot slot, int bookedCount, LocalDate today) {
        int remaining = Math.max(0, slot.getCapacity() - bookedCount);
        int durationMinutes = (int) Duration.between(slot.getStartTime(), slot.getEndTime()).toMinutes();

        // Must agree with BookingService.request — a slot reported as bookable that the
        // booking endpoint then refuses sends the volunteer into an error they could not
        // have seen coming. The minimum notice period is part of that answer.
        String reason = notBookableReason(slot, remaining, today);

        return new OpportunitySlotResponse(
                slot.getId(),
                slot.getOpportunity().getId(),
                slot.getSlotDate(),
                slot.getStartTime(),
                slot.getEndTime(),
                durationMinutes,
                slot.getCapacity(),
                bookedCount,
                remaining,
                slot.getMinAttendance(),
                slot.getStatus(),
                slot.isWaitlistEnabled(),
                reason == null,
                reason,
                slot.getNotes());
    }

    /**
     * Why this slot cannot be booked, or null when it can.
     *
     * <p>Ordered most-specific first, so a full slot in the past reads as past rather
     * than full. The caller needs the reason as well as the boolean: "Full" and "too
     * soon" lead to different next steps - a waiting list helps with one and not the
     * other.
     */
    private String notBookableReason(OpportunitySlot slot, int remaining, LocalDate today) {
        if (slot.getSlotDate().isBefore(today)) {
            return "PAST";
        }
        if (slot.getStatus() != SlotStatus.OPEN) {
            return slot.getStatus() == SlotStatus.CANCELLED ? "CANCELLED" : "CLOSED";
        }
        long daysAway = ChronoUnit.DAYS.between(today, slot.getSlotDate());
        if (daysAway < slot.getOpportunity().getMinNoticeDays()) {
            return "TOO_SOON";
        }
        if (remaining <= 0) {
            return "FULL";
        }
        return null;
    }
}
