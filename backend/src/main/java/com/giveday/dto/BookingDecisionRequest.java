package com.giveday.dto;

import jakarta.validation.constraints.Size;

/** An organisation's reply when accepting or declining a request. */
public record BookingDecisionRequest(@Size(max = 2000) String organisationResponse) {
}
