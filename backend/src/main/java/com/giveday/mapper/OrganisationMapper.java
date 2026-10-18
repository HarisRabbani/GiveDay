package com.giveday.mapper;

import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.dto.OrganisationResponse;
import com.giveday.dto.OrganisationSummaryResponse;
import com.giveday.dto.OrganisationImageResponse;
import com.giveday.dto.PublicOrganisationResponse;
import org.springframework.stereotype.Component;

@Component
public class OrganisationMapper {

    public OrganisationResponse toResponse(Organisation organisation, OrganisationRole callerRole) {
        return new OrganisationResponse(
                organisation.getId(),
                organisation.getSlug(),
                organisation.getName(),
                organisation.getDescription(),
                organisation.getWebsite(),
                organisation.getOrganisationType(),
                organisation.getCharityNumber(),
                organisation.getLogoMedia() == null ? null : organisation.getLogoMedia().getId(),
                organisation.getPublicEmail(),
                organisation.getPublicTelephone(),
                organisation.isShowPublicEmail(),
                organisation.isShowPublicTelephone(),
                organisation.getAddressLine1(),
                organisation.getAddressLine2(),
                organisation.getCity(),
                organisation.getPostcode(),
                organisation.getLatitude(),
                organisation.getLongitude(),
                organisation.getStatus(),
                organisation.getVerificationNotes(),
                organisation.getVerificationSubmittedAt(),
                organisation.getVerifiedAt(),
                organisation.getRejectedAt(),
                organisation.getRatingAverage(),
                organisation.getRatingCount(),
                callerRole,
                organisation.getCreatedAt(),
                organisation.getUpdatedAt());
    }

    public OrganisationSummaryResponse toSummary(Organisation organisation, OrganisationRole callerRole) {
        return new OrganisationSummaryResponse(
                organisation.getId(),
                organisation.getSlug(),
                organisation.getName(),
                organisation.getLogoMedia() == null ? null : organisation.getLogoMedia().getId(),
                organisation.getStatus(),
                callerRole);
    }

    /**
     * Public/private contact fields are gated on the organisation's own show flags here,
     * so no caller of this method can accidentally leak an email or phone number that
     * was never meant to be public.
     */
    public PublicOrganisationResponse toPublicResponse(Organisation organisation) {
        return toPublicResponse(organisation, java.util.List.of());
    }

    /**
     * @param images the organisation's gallery; only APPROVED media should be passed in
     *               for a public caller.
     */
    public PublicOrganisationResponse toPublicResponse(Organisation organisation,
                                                       java.util.List<OrganisationImageResponse> images) {
        return new PublicOrganisationResponse(
                organisation.getId(),
                organisation.getSlug(),
                organisation.getName(),
                organisation.getDescription(),
                organisation.getWebsite(),
                organisation.getOrganisationType(),
                organisation.getCharityNumber(),
                organisation.getStatus() == com.giveday.domain.OrganisationStatus.VERIFIED,
                organisation.getLogoMedia() == null ? null : organisation.getLogoMedia().getId(),
                images,
                organisation.isShowPublicEmail() ? organisation.getPublicEmail() : null,
                organisation.isShowPublicTelephone() ? organisation.getPublicTelephone() : null,
                organisation.getCity(),
                organisation.getPostcode(),
                organisation.getLatitude(),
                organisation.getLongitude(),
                organisation.getRatingAverage(),
                organisation.getRatingCount());
    }
}
