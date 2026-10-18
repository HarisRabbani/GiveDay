package com.giveday.dto;

import jakarta.validation.constraints.Min;

public record WaitlistJoinRequest(@Min(1) int partySize) {
}
