package com.giveday.dto;

import com.giveday.service.PasswordPolicy;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RegisterRequest(
        @NotBlank @Email @Size(max = 320) String email,
        @NotBlank @Size(min = PasswordPolicy.MIN_LENGTH, max = 200) String password,
        @NotBlank @Size(max = 120) String displayName,
        @Size(max = 40) String telephone) {
}
