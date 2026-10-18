package com.giveday.dto;

import com.giveday.domain.OrganisationRole;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record InviteMemberRequest(
        @NotBlank @Email String email,
        @NotNull OrganisationRole orgRole) {
}
