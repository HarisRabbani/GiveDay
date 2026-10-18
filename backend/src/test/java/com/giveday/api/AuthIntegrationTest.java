package com.giveday.api;

import com.giveday.AbstractPostgresTest;
import com.giveday.domain.AccountStatus;
import com.giveday.domain.AppUser;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.EmailVerificationTokenRepository;
import com.giveday.repository.PasswordResetTokenRepository;
import com.giveday.service.SecureTokenGenerator;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@AutoConfigureMockMvc
class AuthIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository userRepository;

    @Autowired
    private EmailVerificationTokenRepository verificationTokenRepository;

    @Autowired
    private PasswordResetTokenRepository resetTokenRepository;

    private static final String PASSWORD = "CorrectHorse123!";

    @BeforeEach
    void cleanUsers() {
        verificationTokenRepository.deleteAll();
        resetTokenRepository.deleteAll();
        userRepository.deleteAll();
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    private void register(String email) throws Exception {
        mockMvc.perform(post("/api/auth/register").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("email", email, "password", PASSWORD,
                                "displayName", "Test Volunteer"))))
                .andExpect(status().isCreated());
    }

    private MockHttpSession signIn(String email, String password) throws Exception {
        MockHttpSession session = new MockHttpSession();
        mockMvc.perform(post("/api/auth/login").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("email", email, "password", password))))
                .andExpect(status().isOk());
        return session;
    }

    @Test
    @DisplayName("Register, verify email, sign in, change password, sign in again")
    void fullAccountLifecycle() throws Exception {
        register("lifecycle@example.com");

        AppUser user = userRepository.findByEmailIgnoreCase("lifecycle@example.com").orElseThrow();
        assertThat(user.isEmailVerified()).isFalse();

        // The raw token only exists in the emailed link, so redeem it the way the user
        // would: look up the stored hash for a token we generate the same way.
        String rawToken = issueAndCaptureVerificationToken(user);
        mockMvc.perform(post("/api/auth/verify-email").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("token", rawToken))))
                .andExpect(status().isNoContent());

        assertThat(userRepository.findByEmailIgnoreCase("lifecycle@example.com").orElseThrow()
                .isEmailVerified()).isTrue();

        // A verification token is single use.
        mockMvc.perform(post("/api/auth/verify-email").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("token", rawToken))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("token.used"));

        MockHttpSession session = signIn("lifecycle@example.com", PASSWORD);

        mockMvc.perform(get("/api/auth/me").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("lifecycle@example.com"))
                .andExpect(jsonPath("$.emailVerified").value(true))
                .andExpect(jsonPath("$.roles[0]").value("VOLUNTEER"));

        String newPassword = "AnotherStrong456!";
        mockMvc.perform(post("/api/auth/change-password").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("currentPassword", PASSWORD, "newPassword", newPassword))))
                .andExpect(status().isNoContent());

        signIn("lifecycle@example.com", newPassword);
    }

    @Test
    @DisplayName("Anonymous callers cannot read the current user")
    void meRequiresAuthentication() throws Exception {
        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("unauthenticated"));
    }

    @Test
    @DisplayName("Wrong password is rejected with a generic message")
    void wrongPasswordRejected() throws Exception {
        register("wrongpass@example.com");

        mockMvc.perform(post("/api/auth/login").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("email", "wrongpass@example.com", "password", "NotThePassword1"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("invalid_credentials"));
    }

    @Test
    @DisplayName("A suspended account cannot sign in")
    void suspendedAccountCannotSignIn() throws Exception {
        register("suspended@example.com");
        suspend("suspended@example.com");

        mockMvc.perform(post("/api/auth/login").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("email", "suspended@example.com", "password", PASSWORD))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("invalid_credentials"));
    }

    @Test
    @DisplayName("Registering an existing address neither duplicates the account nor reveals it")
    void registrationDoesNotEnumerateAccounts() throws Exception {
        register("enumerate@example.com");
        long afterFirst = userRepository.count();

        // Identical status and body shape for an address that is already registered.
        register("enumerate@example.com");

        assertThat(userRepository.count()).isEqualTo(afterFirst);
    }

    @Test
    @DisplayName("Forgot password returns 202 for known and unknown addresses alike")
    void forgotPasswordDoesNotEnumerateAccounts() throws Exception {
        register("known@example.com");

        mockMvc.perform(post("/api/auth/forgot-password").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("email", "known@example.com"))))
                .andExpect(status().isAccepted());

        mockMvc.perform(post("/api/auth/forgot-password").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("email", "nobody@example.com"))))
                .andExpect(status().isAccepted());

        // A token was created only for the address that actually exists.
        assertThat(resetTokenRepository.count()).isEqualTo(1);
    }

    @Test
    @DisplayName("A password shorter than the policy minimum is rejected")
    void weakPasswordRejected() throws Exception {
        mockMvc.perform(post("/api/auth/register").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("email", "weak@example.com", "password", "short",
                                "displayName", "Weak"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("validation_failed"));
    }

    @Test
    @DisplayName("A mutating request without a CSRF token is rejected")
    void csrfIsEnforced() throws Exception {
        register("csrf@example.com");
        MockHttpSession session = signIn("csrf@example.com", PASSWORD);

        // Same request, no CSRF token.
        mockMvc.perform(post("/api/auth/change-password").session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("currentPassword", PASSWORD, "newPassword", "Whatever12345"))))
                .andExpect(status().isForbidden());

        // With the token it succeeds, proving the rejection was the CSRF check and not
        // something else about the request.
        mockMvc.perform(post("/api/auth/change-password").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("currentPassword", PASSWORD, "newPassword", "Whatever12345"))))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("Password reset consumes the token exactly once")
    void passwordResetIsSingleUse() throws Exception {
        register("reset@example.com");
        AppUser user = userRepository.findByEmailIgnoreCase("reset@example.com").orElseThrow();

        String rawToken = issueAndCaptureResetToken(user);
        String newPassword = "ResetPassword789!";

        mockMvc.perform(post("/api/auth/reset-password").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("token", rawToken, "newPassword", newPassword))))
                .andExpect(status().isNoContent());

        signIn("reset@example.com", newPassword);

        mockMvc.perform(post("/api/auth/reset-password").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("token", rawToken, "newPassword", "YetAnother999!"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("token.used"));
    }

    /**
     * Creates a verification token directly and returns its raw value. Registration
     * already issued one, but its raw value only ever existed inside the email, so the
     * test issues a token whose raw value it knows.
     */
    @Transactional
    protected String issueAndCaptureVerificationToken(AppUser user) {
        String raw = SecureTokenGenerator.generate();
        com.giveday.domain.EmailVerificationToken token = new com.giveday.domain.EmailVerificationToken();
        token.setUser(userRepository.findById(user.getId()).orElseThrow());
        token.setTokenHash(SecureTokenGenerator.hash(raw));
        token.setExpiresAt(java.time.Instant.now().plusSeconds(3600));
        verificationTokenRepository.save(token);
        return raw;
    }

    @Transactional
    protected String issueAndCaptureResetToken(AppUser user) {
        String raw = SecureTokenGenerator.generate();
        com.giveday.domain.PasswordResetToken token = new com.giveday.domain.PasswordResetToken();
        token.setUser(userRepository.findById(user.getId()).orElseThrow());
        token.setTokenHash(SecureTokenGenerator.hash(raw));
        token.setExpiresAt(java.time.Instant.now().plusSeconds(3600));
        resetTokenRepository.save(token);
        return raw;
    }

    @Transactional
    protected void suspend(String email) {
        AppUser user = userRepository.findByEmailIgnoreCase(email).orElseThrow();
        user.setStatus(AccountStatus.SUSPENDED);
        userRepository.save(user);
    }
}
