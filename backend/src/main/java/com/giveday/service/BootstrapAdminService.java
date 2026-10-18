package com.giveday.service;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.AccountStatus;
import com.giveday.domain.AppUser;
import com.giveday.domain.PlatformRole;
import com.giveday.domain.UserNotificationPreference;
import com.giveday.domain.VolunteerProfile;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.UserNotificationPreferenceRepository;
import com.giveday.repository.VolunteerProfileRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

/**
 * Creates the first platform administrator from configuration.
 *
 * <p>Runs only when {@code BOOTSTRAP_ADMIN_EMAIL} and {@code BOOTSTRAP_ADMIN_PASSWORD} are
 * both set <em>and</em> no platform administrator exists yet. It never recreates or
 * overwrites the account on a later startup, and the password is never logged.
 */
@Component
@Order(10)
public class BootstrapAdminService implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(BootstrapAdminService.class);

    private final AppUserRepository userRepository;
    private final UserNotificationPreferenceRepository preferenceRepository;
    private final VolunteerProfileRepository profileRepository;
    private final PasswordEncoder passwordEncoder;
    private final GiveDayProperties properties;

    public BootstrapAdminService(AppUserRepository userRepository,
                                 UserNotificationPreferenceRepository preferenceRepository,
                                 VolunteerProfileRepository profileRepository,
                                 PasswordEncoder passwordEncoder,
                                 GiveDayProperties properties) {
        this.userRepository = userRepository;
        this.preferenceRepository = preferenceRepository;
        this.profileRepository = profileRepository;
        this.passwordEncoder = passwordEncoder;
        this.properties = properties;
    }

    @Override
    public void run(ApplicationArguments args) {
        createIfNeeded();
    }

    /**
     * @return true when an administrator was created by this call.
     */
    @Transactional
    public boolean createIfNeeded() {
        GiveDayProperties.BootstrapAdmin config = properties.bootstrapAdmin();
        if (!config.isConfigured()) {
            return false;
        }
        if (userRepository.existsByPlatformRole(PlatformRole.PLATFORM_ADMIN)) {
            log.debug("A platform administrator already exists; skipping bootstrap.");
            return false;
        }
        if (!PasswordPolicy.isValid(config.password())) {
            log.error("BOOTSTRAP_ADMIN_PASSWORD is shorter than the {} character minimum. "
                    + "No administrator was created.", PasswordPolicy.MIN_LENGTH);
            return false;
        }

        String email = config.email().trim();
        Optional<AppUser> existing = userRepository.findByEmailIgnoreCase(email);
        if (existing.isPresent()) {
            // The account exists but is not yet an administrator: promote it rather than
            // failing, and leave its password alone.
            AppUser user = existing.get();
            user.getPlatformRoles().add(PlatformRole.PLATFORM_ADMIN);
            log.info("Granted the platform administrator role to the existing account {}", email);
            return true;
        }

        AppUser admin = new AppUser();
        admin.setEmail(email);
        admin.setDisplayName("Platform Administrator");
        admin.setPasswordHash(passwordEncoder.encode(config.password()));
        admin.setStatus(AccountStatus.ACTIVE);
        // Bootstrapped from trusted configuration, so no verification email is needed.
        admin.setEmailVerified(true);
        admin.getPlatformRoles().add(PlatformRole.PLATFORM_ADMIN);
        userRepository.save(admin);

        UserNotificationPreference preference = new UserNotificationPreference();
        preference.setUser(admin);
        preferenceRepository.save(preference);

        // Every account is offered the profile screen, so every account gets a profile row.
        VolunteerProfile profile = new VolunteerProfile();
        profile.setUser(admin);
        profileRepository.save(profile);

        // The email is useful operationally; the password must never appear in a log.
        log.info("Created the first platform administrator: {}", email);
        return true;
    }
}
