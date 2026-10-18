package com.giveday.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** A plain-text message body. Never interpreted as HTML on any layer. */
public record SendMessageRequest(@NotBlank @Size(max = 4000) String body) {
}
