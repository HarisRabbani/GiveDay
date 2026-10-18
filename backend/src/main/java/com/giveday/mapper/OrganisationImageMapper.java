package com.giveday.mapper;

import com.giveday.domain.OrganisationImage;
import com.giveday.dto.OrganisationImageResponse;
import org.springframework.stereotype.Component;

@Component
public class OrganisationImageMapper {

    public OrganisationImageResponse toResponse(OrganisationImage image) {
        return new OrganisationImageResponse(
                image.getId(),
                image.getMedia().getId(),
                image.getCaption(),
                image.getSortOrder(),
                image.getMedia().getModerationStatus(),
                image.getCreatedAt());
    }
}
