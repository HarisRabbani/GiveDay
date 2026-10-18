package com.giveday.service;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.AccountStatus;
import com.giveday.domain.AppUser;
import com.giveday.domain.EmailVerificationToken;
import com.giveday.domain.PasswordResetToken;
import com.giveday.domain.PlatformRole;
import com.giveday.domain.UserNotificationPreference;
import com.giveday.domain.VolunteerProfile;
import com.giveday.dto.RegisterRequest;
import com.giveday.dto.RegisterResponse;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.EmailVerificationTokenRepository;
import com.giveday.repository.PasswordResetTokenRepository;
import com.giveday.repository.UserNotificationPreferenceRepository;
import com.giveday.repository.VolunteerProfileRepository;
import com.giveday.support.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Registration, email verification and password recovery.
 *
 * <p>Every flow here is written so that an attacker cannot learn whether an email address
 * has an account: the responses are identical for known and unknown addresses, and the
 * difference is only in which email (if any) is actually sent.
 */
@Service
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final AppUserRepository userRepository;
    private final VolunteerProfileRepository volunteerProfileRepository;
    private final UserNotificationPreferenceRepository preferenceRepository;
    private final EmailVerificationTokenRepository verificationTokenRepository;
    private final PasswordResetTokenRepository resetTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final NotificationDispatcher notifications;
    private final GiveDayProperties properties;
    private final Clock clock;

    public AuthService(AppUserRepository userRepository,
                       VolunteerProfileRepository volunteerProfileRepository,
                       UserNotificationPreferenceRepository preferenceRepository,
                       EmailVerificationTokenRepository verificationTokenRepository,
                       PasswordResetTokenRepository resetTokenRepository,
                       PasswordEncoder passwordEncoder,
                       NotificationDispatcher notifications,
                       GiveDayProperties properties,
                       Clock clock) {
        this.userRepository = userRepository;
        this.volunteerProfileRepository = volunteerProfileRepository;
        this.preferenceRepository = preferenceRepository;
        this.verificationTokenRepository = verificationTokenRepository;
        this.resetTokenRepository = resetTokenRepository;
        this.passwordEncoder = passwordEncoder;
        this.notifications = notifications;
        this.properties = properties;
        this.clock = clock;
    }

    /**
     * Registers a volunteer account.
     *
     * <p>When the address is already registered no second account is created and no error
     * is returned; the existing owner is emailed instead. The caller cannot tell the two
     * cases apart, which is what stops this endpoint being used to enumerate accounts.
     */
    @Transactional
    public RegisterResponse register(RegisterRequest request) {
        if (!PasswordPolicy.isValid(request.password())) {
            throw ApiException.badRequest("password.too_weak",
                    "Your password must be at least " + PasswordPolicy.MIN_LENGTH + " characters");
        }

        Optional<AppUser> existing = userRepository.findByEmailIgnoreCase(request.email());
        if (existing.isPresent()) {
            sendAlreadyRegisteredEmail(existing.get());
            // Same shape as a real registration, with an opaque id.
            return new RegisterResponse(UUID.randomUUID(), request.email(), request.displayName());
        }

        AppUser user = new AppUser();
        user.setEmail(request.email().trim());
        user.setDisplayName(request.displayName().trim());
        user.setTelephone(blankToNull(request.telephone()));
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setStatus(AccountStatus.ACTIVE);
        user.setEmailVerified(false);
        user.getPlatformRoles().add(PlatformRole.VOLUNTEER);
        userRepository.save(user);

        VolunteerProfile profile = new VolunteerProfile();
        profile.setUser(user);
        volunteerProfileRepository.save(profile);

        UserNotificationPreference preference = new UserNotificationPreference();
        preference.setUser(user);
        preferenceRepository.save(preference);

        issueVerificationEmail(user);
        return new RegisterResponse(user.getId(), user.getEmail(), user.getDisplayName());
    }

    /** Creates a verification token and emails the link. Safe to call repeatedly. */
    @Transactional
    public void issueVerificationEmail(AppUser user) {
        String rawToken = SecureTokenGenerator.generate();

        EmailVerificationToken token = new EmailVerificationToken();
        token.setUser(user);
        token.setTokenHash(SecureTokenGenerator.hash(rawToken));
        token.setExpiresAt(Instant.now(clock).plus(properties.tokens().emailVerificationTtl()));
        verificationTokenRepository.save(token);

        Map<String, Object> model = baseModel("Confirm your email address",
                List.of("Welcome to GiveDay. Please confirm your email address so you can "
                        + "request bookings and receive updates about them."));
        model.put("actionUrl", absoluteUrl("/verify-email?token=" + rawToken));
        model.put("actionLabel", "Confirm email address");
        notifications.sendTransactionalEmail(user.getEmail(), "Confirm your GiveDay email address",
                "notification", model);
    }

    /** Redeems a verification token. One use only, and only before it expires. */
    @Transactional
    public void verifyEmail(String rawToken) {
        EmailVerificationToken token = verificationTokenRepository
                .findByTokenHash(SecureTokenGenerator.hash(rawToken))
                .orElseThrow(() -> ApiException.badRequest("token.invalid",
                        "That link is not valid. Request a new one."));

        if (token.getUsedAt() != null) {
            throw ApiException.badRequest("token.used", "That link has already been used.");
        }
        if (token.getExpiresAt().isBefore(Instant.now(clock))) {
            throw ApiException.badRequest("token.expired", "That link has expired. Request a new one.");
        }

        token.setUsedAt(Instant.now(clock));
        AppUser user = token.getUser();
        user.setEmailVerified(true);
    }

    /**
     * Sends a fresh verification email if the address belongs to an unverified account.
     * Always completes silently so the caller learns nothing about the address.
     */
    @Transactional
    public void resendVerification(String email) {
        userRepository.findByEmailIgnoreCase(email)
                .filter(user -> !user.isEmailVerified())
                .filter(user -> user.getStatus() == AccountStatus.ACTIVE)
                .ifPresent(this::issueVerificationEmail);
    }

    /**
     * Starts password recovery. Always completes silently: the response is identical
     * whether or not the address is registered.
     */
    @Transactional
    public void forgotPassword(String email) {
        Optional<AppUser> found = userRepository.findByEmailIgnoreCase(email)
                .filter(user -> user.getStatus() != AccountStatus.DISABLED)
                .filter(user -> user.getAnonymisedAt() == null);
        if (found.isEmpty()) {
            return;
        }
        AppUser user = found.get();

        String rawToken = SecureTokenGenerator.generate();
        PasswordResetToken token = new PasswordResetToken();
        token.setUser(user);
        token.setTokenHash(SecureTokenGenerator.hash(rawToken));
        token.setExpiresAt(Instant.now(clock).plus(properties.tokens().passwordResetTtl()));
        resetTokenRepository.save(token);

        Map<String, Object> model = baseModel("Reset your password",
                List.of("Somebody asked to reset the password for your GiveDay account. "
                                + "If that was not you, you can ignore this email and nothing will change.",
                        "This link can only be used once, and expires in "
                                + properties.tokens().passwordResetTtl().toHours() + " hours."));
        model.put("actionUrl", absoluteUrl("/reset-password?token=" + rawToken));
        model.put("actionLabel", "Reset password");
        notifications.sendTransactionalEmail(user.getEmail(), "Reset your GiveDay password",
                "notification", model);
    }

    /** Redeems a reset token and sets the new password. One use only. */
    @Transactional
    public void resetPassword(String rawToken, String newPassword) {
        if (!PasswordPolicy.isValid(newPassword)) {
            throw ApiException.badRequest("password.too_weak",
                    "Your password must be at least " + PasswordPolicy.MIN_LENGTH + " characters");
        }

        PasswordResetToken token = resetTokenRepository
                .findByTokenHash(SecureTokenGenerator.hash(rawToken))
                .orElseThrow(() -> ApiException.badRequest("token.invalid",
                        "That link is not valid. Request a new one."));

        if (token.getUsedAt() != null) {
            throw ApiException.badRequest("token.used", "That link has already been used.");
        }
        if (token.getExpiresAt().isBefore(Instant.now(clock))) {
            throw ApiException.badRequest("token.expired", "That link has expired. Request a new one.");
        }

        token.setUsedAt(Instant.now(clock));
        AppUser user = token.getUser();
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        log.info("Password reset completed for user {}", user.getId());
    }

    /** Changes the password of the signed-in user, after re-checking the current one. */
    @Transactional
    public void changePassword(UUID userId, String currentPassword, String newPassword) {
        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account"));

        if (!passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw ApiException.badRequest("password.incorrect", "Your current password is not correct");
        }
        if (!PasswordPolicy.isValid(newPassword)) {
            throw ApiException.badRequest("password.too_weak",
                    "Your password must be at least " + PasswordPolicy.MIN_LENGTH + " characters");
        }
        if (passwordEncoder.matches(newPassword, user.getPasswordHash())) {
            throw ApiException.badRequest("password.unchanged",
                    "Your new password must be different from your current one");
        }

        user.setPasswordHash(passwordEncoder.encode(newPassword));
        log.info("Password changed for user {}", user.getId());
    }

    @Transactional
    public void recordLogin(UUID userId) {
        userRepository.findById(userId).ifPresent(user -> user.setLastLoginAt(Instant.now(clock)));
    }

    private void sendAlreadyRegisteredEmail(AppUser user) {
        Map<String, Object> model = baseModel("You already have a GiveDay account",
                List.of("Somebody tried to register a GiveDay account with this email address, "
                                + "but you already have one.",
                        "If that was you, sign in instead. If you have forgotten your password, "
                                + "you can reset it."));
        model.put("actionUrl", absoluteUrl("/signin"));
        model.put("actionLabel", "Sign in");
        notifications.sendTransactionalEmail(user.getEmail(), "You already have a GiveDay account",
                "notification", model);
    }

    private Map<String, Object> baseModel(String heading, List<String> paragraphs) {
        Map<String, Object> model = new LinkedHashMap<>();
        model.put("heading", heading);
        model.put("paragraphs", paragraphs);
        return model;
    }

    private String absoluteUrl(String path) {
        String base = properties.appUrl();
        String trimmed = base.endsWith("/") ? base.substring(0, base.length() - 1) : base;
        return trimmed + path;
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
