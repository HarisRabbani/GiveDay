package com.giveday.security;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Proves two hardening claims that nothing else in the suite exercises from the outside:
 * that the configured rate limits actually cut a caller off with 429, and that the security
 * headers and error bodies a real HTTP response carries do not hand an attacker anything
 * useful.
 *
 * <p>Rate limiting is disabled in {@code application-test.yml} so the rest of the suite is not
 * at the mercy of request counts; it is switched back on here, with low limits, so each test
 * only needs a handful of requests to prove the boundary.
 */
@AutoConfigureMockMvc
@Import(TestDataFactory.class)
@SpringBootTest(properties = {
        "giveday.rate-limit.enabled=true",
        "giveday.rate-limit.login-per-minute=3",
        "giveday.rate-limit.registration-per-hour=3"
})
class SecurityHardeningIntegrationTest extends AbstractPostgresTest {

    private static final String PASSWORD = TestDataFactory.PASSWORD;

    /**
     * Presents the request as coming from a given address.
     *
     * <p>Sets the socket address rather than {@code X-Forwarded-For}: that header is only
     * believed from a configured trusted proxy, and honouring it from anyone was the
     * bypass {@code AccountAndProxyTrustIntegrationTest} now guards against. These tests
     * are about distinguishing genuinely different callers, so they move the real thing.
     */
    private static RequestPostProcessor peer(String address) {
        return request -> {
            request.setRemoteAddr(address);
            return request;
        };
    }

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private TestDataFactory fixtures;

    private AppUser volunteer;

    @BeforeEach
    void setUp() {
        // The context, and so the database, is shared across every test method in this
        // class; a unique email per run keeps each test independent of what earlier ones
        // left behind (there is no @Transactional rollback here, since a rolled-back
        // transaction would also erase the rate limiter's own view of what happened).
        volunteer = fixtures.volunteer("rate-limited-volunteer-" + UUID.randomUUID() + "@example.com");
    }

    @Test
    @DisplayName("A caller is refused with 429 once they exceed the configured login rate")
    void loginIsRateLimitedAfterTheConfiguredNumberOfAttempts() throws Exception {
        // The RateLimiter bean is a singleton shared by every test method in this class,
        // and its buckets are keyed by (bucket, identity, window) with no reset between
        // tests, so a fixed, test-specific caller address keeps this test's bucket from
        // being polluted by, or polluting, the address-keyed assertions elsewhere in
        // this class.
        String callerAddress = "198.51.100.1";

        // The first three attempts (the configured limit) are within budget, whatever
        // their outcome; login is genuine each time so none of them is refused for any
        // other reason than the rate limit under test.
        for (int i = 0; i < 3; i++) {
            mockMvc.perform(post("/api/auth/login").with(csrf())
                            .with(peer(callerAddress))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(
                                    Map.of("email", volunteer.getEmail(), "password", PASSWORD))))
                    .andExpect(status().isOk());
        }

        mockMvc.perform(post("/api/auth/login").with(csrf())
                        .with(peer(callerAddress))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("email", volunteer.getEmail(), "password", PASSWORD))))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("rate_limited"));
    }

    @Test
    @DisplayName("The login rate limit tracks an email address regardless of the caller's apparent address")
    void loginRateLimitTracksEmailIndependentlyOfClientAddress() throws Exception {
        // AuthController checks the login bucket once keyed by email and once keyed by
        // the caller's address (AuthController#clientIdentity). A fresh caller address on
        // every request resets the address-keyed bucket each time, so if this still trips
        // at the configured limit, it can only be the email-keyed bucket doing its job.
        for (int i = 0; i < 3; i++) {
            mockMvc.perform(post("/api/auth/login").with(csrf())
                            .with(peer("203.0.113." + i))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(
                                    Map.of("email", volunteer.getEmail(), "password", "wrong-password"))))
                    .andExpect(status().isUnauthorized());
        }

        mockMvc.perform(post("/api/auth/login").with(csrf())
                        .with(peer("203.0.113.99"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("email", volunteer.getEmail(), "password", "wrong-password"))))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("rate_limited"));
    }

    @Test
    @DisplayName("The login rate limit also tracks the caller's address regardless of which account it tries")
    void loginRateLimitTracksClientAddressIndependentlyOfEmail() throws Exception {
        // Mirror image of the previous test: a different, unregistered email on every
        // attempt defeats the email-keyed bucket, so a 429 here can only come from the
        // address-keyed bucket. A dedicated address (rather than MockMvc's shared default
        // remote address) keeps this test's bucket independent of the others.
        String callerAddress = "198.51.100.2";
        for (int i = 0; i < 3; i++) {
            mockMvc.perform(post("/api/auth/login").with(csrf())
                            .with(peer(callerAddress))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(
                                    Map.of("email", "no-such-user-" + i + "@example.com", "password", "wrong-password"))))
                    .andExpect(status().isUnauthorized());
        }

        mockMvc.perform(post("/api/auth/login").with(csrf())
                        .with(peer(callerAddress))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("email", "no-such-user-final@example.com", "password", "wrong-password"))))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("rate_limited"));
    }

    @Test
    @DisplayName("A caller is refused with 429 once they exceed the configured registration rate")
    void registrationIsRateLimitedAfterTheConfiguredNumberOfAttempts() throws Exception {
        for (int i = 0; i < 3; i++) {
            mockMvc.perform(post("/api/auth/register").with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "email", "new-signup-" + i + "@example.com",
                                    "password", "CorrectHorse123!",
                                    "displayName", "New Signup " + i))))
                    .andExpect(status().isCreated());
        }

        mockMvc.perform(post("/api/auth/register").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "new-signup-final@example.com",
                                "password", "CorrectHorse123!",
                                "displayName", "New Signup Final"))))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("rate_limited"));
    }

    @Test
    @DisplayName("Security headers are present on a real response")
    void securityHeadersArePresentOnResponses() throws Exception {
        // The HSTS header writer only fires for a request it considers secure, so the
        // request is marked secure here rather than relaxing that behaviour anywhere.
        mockMvc.perform(get("/api/auth/csrf").secure(true))
                .andExpect(status().isNoContent())
                .andExpect(header().string("X-Frame-Options", "DENY"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("Referrer-Policy", "same-origin"))
                .andExpect(header().exists("Strict-Transport-Security"));
    }

    @Test
    @DisplayName("A 404 response body does not leak a stack trace, SQL or a filesystem path")
    void notFoundResponseDoesNotLeakInternalDetails() throws Exception {
        String body = mockMvc.perform(get("/api/opportunities/" + UUID.randomUUID()))
                .andExpect(status().isNotFound())
                .andReturn().getResponse().getContentAsString();

        assertNoInternalDetailsLeak(body);
    }

    @Test
    @DisplayName("A validation failure response body does not leak a stack trace, SQL or a filesystem path")
    void validationFailureResponseDoesNotLeakInternalDetails() throws Exception {
        // Missing every required field trips bean validation before any service code runs.
        String body = mockMvc.perform(post("/api/auth/register").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andReturn().getResponse().getContentAsString();

        assertNoInternalDetailsLeak(body);
    }

    private void assertNoInternalDetailsLeak(String body) {
        String lowerCase = body.toLowerCase(java.util.Locale.ROOT);
        assertThat(lowerCase).doesNotContain("trace");
        assertThat(lowerCase).doesNotContain("exception");
        assertThat(lowerCase).doesNotContain("select ");
        assertThat(body).doesNotContain("C:\\");
        assertThat(body).doesNotContain("/app/");
    }
}
