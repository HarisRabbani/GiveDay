package com.giveday.admin;

import com.giveday.domain.PlatformRole;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Grants or revokes one platform role on one account. */
public record ChangeRoleRequest(
        @NotNull PlatformRole role,
        @NotNull Boolean grant,
        @Size(max = 1000) String reason) {
}
