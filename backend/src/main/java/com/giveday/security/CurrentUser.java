package com.giveday.security;

import com.giveday.support.ApiException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import java.util.Optional;
import java.util.UUID;

/**
 * Single access point for the authenticated principal.
 *
 * <p>Services take this rather than reaching into {@link SecurityContextHolder}
 * directly, which keeps the authorisation checks easy to find and to test.
 */
@Component
public class CurrentUser {

    public Optional<AppUserPrincipal> find() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            return Optional.empty();
        }
        if (authentication.getPrincipal() instanceof AppUserPrincipal principal) {
            return Optional.of(principal);
        }
        return Optional.empty();
    }

    /** The authenticated principal, or 401 if the request is anonymous. */
    public AppUserPrincipal require() {
        return find().orElseThrow(() -> new ApiException(
                org.springframework.http.HttpStatus.UNAUTHORIZED, "unauthenticated",
                "Authentication is required"));
    }

    public UUID requireId() {
        return require().getId();
    }

    public Optional<UUID> findId() {
        return find().map(AppUserPrincipal::getId);
    }

    public boolean isPlatformAdmin() {
        return find().map(principal -> principal.hasRole("PLATFORM_ADMIN")).orElse(false);
    }
}
