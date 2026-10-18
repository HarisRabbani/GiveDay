package com.giveday.security;

import com.giveday.domain.AccountStatus;
import com.giveday.domain.AppUser;
import com.giveday.domain.PlatformRole;
import com.giveday.repository.AppUserRepository;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Set;
import java.util.stream.Collectors;

/**
 * Loads the authenticated principal from {@code app_user}, keyed by email.
 *
 * <p>Consumed by {@link com.giveday.security.SecurityConfig}'s {@code AuthenticationManager}.
 * A SUSPENDED or DISABLED account is reported as disabled/locked so Spring Security's
 * {@code DaoAuthenticationProvider} refuses the login without this service having to
 * duplicate that decision.
 */
@Service
public class DatabaseUserDetailsService implements UserDetailsService {

    private final AppUserRepository appUserRepository;

    public DatabaseUserDetailsService(AppUserRepository appUserRepository) {
        this.appUserRepository = appUserRepository;
    }

    @Override
    @Transactional(readOnly = true)
    public UserDetails loadUserByUsername(String email) throws UsernameNotFoundException {
        AppUser user = appUserRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new UsernameNotFoundException("Unknown account"));

        boolean enabled = user.getStatus() == AccountStatus.ACTIVE;
        Set<String> roles = user.getPlatformRoles().stream().map(PlatformRole::name)
                .collect(Collectors.toUnmodifiableSet());

        return new AppUserPrincipal(user.getId(), user.getEmail(), user.getDisplayName(),
                user.getPasswordHash(), enabled, user.isEmailVerified(), roles);
    }
}
