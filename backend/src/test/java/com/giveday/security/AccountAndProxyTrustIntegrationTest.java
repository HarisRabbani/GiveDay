package com.giveday.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.config.GiveDayProperties;
import com.giveday.domain.AccountStatus;
import com.giveday.domain.AppUser;
import com.giveday.repository.AppUserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Two controls that were each bypassable, and each looked fine from the outside.
 *
 * <p>Suspension used to be refused at sign-in only. The principal is built once and then
 * lives in the session, so a session opened before the suspension kept full write access
 * until its owner chose to sign out - precisely the person a moderator is trying to stop.
 *
 * <p>The rate limiter used to key on {@code X-Forwarded-For} whenever it was present.
 * Any client can set that header, so every caller had an unlimited supply of fresh
 * buckets, and the registration and password-reset limits were effectively absent.
 *
 * <p>This class deliberately leaves {@code trusted-proxies} at its empty default, which
 * is the shape of the documented single-container deployment.
 */
@AutoConfigureMockMvc
@Import(TestDataFactory.class)
@SpringBootTest(properties = {
        "giveday.rate-limit.enabled=true",
        "giveday.rate-limit.registration-per-hour=2"
})
class AccountAndProxyTrustIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private TestDataFactory fixtures;
    @Autowired
    private AppUserRepository userRepository;
    @Autowired
    private GiveDayProperties properties;

    @Test
    @DisplayName("Suspending an account ends the session it already holds, not just future sign-ins")
    void suspensionEndsAnAlreadyOpenSession() throws Exception {
        AppUser volunteer = fixtures.volunteer("live-session-" + UUID.randomUUID() + "@example.com");

        // Sign in while still active and keep the session, exactly as a browser would.
        MockHttpSession session = (MockHttpSession) mockMvc.perform(post("/api/auth/login").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("email", volunteer.getEmail(), "password", TestDataFactory.PASSWORD))))
                .andExpect(status().isOk())
                .andReturn()
                .getRequest()
                .getSession(false);

        mockMvc.perform(get("/api/bookings/mine").session(session))
                .andExpect(status().isOk());

        suspend(volunteer);

        // The same session, the same cookie - now refused, and told why.
        mockMvc.perform(get("/api/bookings/mine").session(session))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("account_suspended"));

        // Still refused on the next request: the check is per request, not a one-off.
        mockMvc.perform(get("/api/bookings/mine").session(session))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("account_suspended"));
    }

    @Test
    @DisplayName("A suspended session cannot write either")
    void suspensionBlocksWritesFromAnOpenSession() throws Exception {
        AppUser volunteer = fixtures.volunteer("live-write-" + UUID.randomUUID() + "@example.com");

        MockHttpSession session = (MockHttpSession) mockMvc.perform(post("/api/auth/login").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("email", volunteer.getEmail(), "password", TestDataFactory.PASSWORD))))
                .andExpect(status().isOk())
                .andReturn().getRequest().getSession(false);

        suspend(volunteer);

        mockMvc.perform(post("/api/profile").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("account_suspended"));
    }

    @Test
    @DisplayName("A suspended caller can still read who they are, so the UI can explain why")
    void suspendedCallerCanStillReachAuthMe() throws Exception {
        AppUser volunteer = fixtures.volunteer("still-me-" + UUID.randomUUID() + "@example.com");

        MockHttpSession session = (MockHttpSession) mockMvc.perform(post("/api/auth/login").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("email", volunteer.getEmail(), "password", TestDataFactory.PASSWORD))))
                .andExpect(status().isOk())
                .andReturn().getRequest().getSession(false);

        suspend(volunteer);

        mockMvc.perform(get("/api/auth/me").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SUSPENDED"));
    }

    @Test
    @DisplayName("The rate limit this class relies on is actually switched on")
    void rateLimitingIsEnabledForThisContext() {
        // application-test.yml disables rate limiting for the rest of the suite. If the
        // class-level override below it ever stops applying, the X-Forwarded-For test
        // would pass every request and look like a fix that works — so assert the
        // premise separately rather than letting it fail silently.
        assertThat(properties.rateLimit().enabled()).isTrue();
        assertThat(properties.rateLimit().registrationPerHour()).isEqualTo(2);
        assertThat(properties.security().trustedProxyList())
                .as("this class tests the untrusted-peer case")
                .isEmpty();
    }

    @Test
    @DisplayName("Spoofing X-Forwarded-For does not buy a fresh registration rate-limit bucket")
    void forwardedForIsIgnoredFromAnUntrustedPeer() throws Exception {
        // The limit is 2 per hour, keyed on the caller. A fresh spoofed address on every
        // request would reset that bucket each time if the header were believed, so the
        // third request would succeed. It must not.
        for (int i = 0; i < 2; i++) {
            mockMvc.perform(post("/api/auth/register").with(csrf())
                            .header("X-Forwarded-For", "203.0.113." + i)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "email", "xff-" + UUID.randomUUID() + "@example.com",
                                    "password", "ProxyTrust123!",
                                    "displayName", "Proxy Trust"))))
                    .andExpect(status().isCreated());
        }

        mockMvc.perform(post("/api/auth/register").with(csrf())
                        .header("X-Forwarded-For", "203.0.113.200")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "xff-" + UUID.randomUUID() + "@example.com",
                                "password", "ProxyTrust123!",
                                "displayName", "Proxy Trust"))))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("rate_limited"));
    }

    private void suspend(AppUser user) {
        AppUser stored = userRepository.findById(user.getId()).orElseThrow();
        stored.setStatus(AccountStatus.SUSPENDED);
        userRepository.saveAndFlush(stored);
    }
}
