package com.giveday.dto;

import com.giveday.domain.OrganisationType;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/** The full set of organisation fields an org admin may edit. */
public record UpdateOrganisationRequest(
        @NotBlank @Size(max = 200) String name,
        @Size(max = 4000) String description,
        @Size(max = 500) String website,
        @NotNull OrganisationType organisationType,
        @Size(max = 64) String charityNumber,
        @Email @Size(max = 320) String publicEmail,
        @Size(max = 40) String publicTelephone,
        boolean showPublicEmail,
        boolean showPublicTelephone,
        @Size(max = 200) String addressLine1,
        @Size(max = 200) String addressLine2,
        @Size(max = 120) String city,
        @Size(max = 16) String postcode,
        @DecimalMin("-90") @DecimalMax("90") BigDecimal latitude,
        @DecimalMin("-180") @DecimalMax("180") BigDecimal longitude) {
}
