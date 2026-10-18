package com.giveday.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record OpportunitySkillRequest(
        @NotBlank @Size(max = 120) String skill,
        boolean required) {
}
