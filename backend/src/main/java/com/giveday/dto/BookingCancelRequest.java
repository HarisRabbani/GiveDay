package com.giveday.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Cancelling a confirmed booking always requires a reason, for the other side. */
public record BookingCancelRequest(@NotBlank @Size(max = 1000) String cancellationReason) {
}
