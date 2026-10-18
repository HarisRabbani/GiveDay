package com.giveday.dto;

import java.util.UUID;

public record OpportunitySkillResponse(UUID id, String skill, boolean required) {
}
