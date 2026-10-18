package com.giveday.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AccountStatus;
import com.giveday.domain.AppUser;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.VolunteerProfileRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Two classes of response the caller could do nothing about.
 *
 * <p>{@code GET /api/profile} used to 404 for any account created outside registration -
 * the bootstrap administrator and every organisation user - because it required a
 * {@code volunteer_profile} row that only {@code AuthService.register} created. The
 * profile screen showed a generic error, permanently, for those accounts.
 *
 * <p>A wrong HTTP verb or content type used to fall through to the catch-all handler and
 * be reported as 500, logged as "Unhandled exception". Wrong for the client, and it buries
 * real 500s: any crawler probing with the wrong verb produces one.
 *
 * <p>And closing an account used to ignore the last-administrator rule that the members
 * endpoint enforces, so the sole administrator of an organisation could strand it.
 */
@AutoConfigureMockMvc
@Import(TestDataFactory.class)
class ProfileAndProtocolIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private TestDataFactory fixtures;
    @Autowired
    private VolunteerProfileRepository profileRepository;
    @Autowired
    private AppUserRepository userRepository;

    @Test
    @DisplayName("An account with no profile row gets one on first read, rather than a 404")
    void profileIsCreatedOnFirstRead() throws Exception {
        AppUser user = fixtures.volunteer("no-profile-" + UUID.randomUUID() + "@example.com");

        // Reproduce the accounts the bootstrap admin and the demo seeder used to create:
        // a valid, signed-in user with no volunteer_profile row behind it.
        profileRepository.deleteById(user.getId());
        profileRepository.flush();
        assertThat(profileRepository.findById(user.getId())).isEmpty();

        MockHttpSession session = signIn(user.getEmail());

        mockMvc.perform(get("/api/profile").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(user.getId().toString()))
                .andExpect(jsonPath("$.email").value(user.getEmail()));

        assertThat(profileRepository.findById(user.getId()))
                .as("the read should have created the missing row")
                .isPresent();
    }

    @Test
    @DisplayName("Notification preferences are likewise created on first read")
    void preferencesAreCreatedOnFirstRead() throws Exception {
        AppUser user = fixtures.volunteer("no-prefs-" + UUID.randomUUID() + "@example.com");
        MockHttpSession session = signIn(user.getEmail());

        mockMvc.perform(get("/api/profile/notification-preferences").session(session))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("A wrong HTTP verb is 405 with an Allow header, not 500")
    void wrongVerbIsMethodNotAllowed() throws Exception {
        AppUser user = fixtures.volunteer("verb-" + UUID.randomUUID() + "@example.com");
        MockHttpSession session = signIn(user.getEmail());

        // /api/profile exists for GET and PUT, but not PATCH.
        mockMvc.perform(patch("/api/profile").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.code").value("method_not_allowed"))
                .andExpect(header().exists("Allow"));
    }

    @Test
    @DisplayName("A wrong verb on a read-only public route is 401, because authentication is decided first")
    void wrongVerbOnPublicRouteIsUnauthenticated() throws Exception {
        // /api/reference/** is permitAll for GET only, so a POST falls through to the
        // `/api/** authenticated()` rule and is refused before any handler is matched.
        // That ordering is correct — the caller is told to authenticate rather than being
        // told which verbs the endpoint would accept — so this asserts 401, not 405.
        mockMvc.perform(post("/api/reference/all").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("A signed-in caller using the wrong verb on that route does get 405")
    void wrongVerbOnPublicRouteIsMethodNotAllowedOnceAuthenticated() throws Exception {
        AppUser user = fixtures.volunteer("public-verb-" + UUID.randomUUID() + "@example.com");
        MockHttpSession session = signIn(user.getEmail());

        mockMvc.perform(post("/api/reference/all").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.code").value("method_not_allowed"));
    }

    @Test
    @DisplayName("A body in a content type the endpoint cannot read is 415, not 500")
    void wrongContentTypeIsUnsupportedMediaType() throws Exception {
        AppUser user = fixtures.volunteer("media-" + UUID.randomUUID() + "@example.com");
        MockHttpSession session = signIn(user.getEmail());

        mockMvc.perform(put("/api/profile").with(csrf()).session(session)
                        .contentType(MediaType.TEXT_PLAIN).content("not json"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.code").value("unsupported_media_type"));
    }

    @Test
    @DisplayName("Closing an account is refused while it is an organisation's only administrator")
    void soleOrganisationAdminCannotCloseTheirAccount() throws Exception {
        // Removing the last administrator through the members endpoint is already refused.
        // Closing the account reaches the same end state by a different door, and left
        // unguarded it strands the organisation: listings stay public and bookable with
        // nobody able to accept a request or take them down.
        AppUser soleAdmin = fixtures.volunteer("sole-admin-" + UUID.randomUUID() + "@example.com");
        Organisation organisation = fixtures.verifiedOrganisation(
                "Sole Admin Trust " + UUID.randomUUID().toString().substring(0, 8));
        fixtures.member(organisation, soleAdmin, OrganisationRole.ADMIN);

        MockHttpSession session = signIn(soleAdmin.getEmail());

        mockMvc.perform(delete("/api/profile").with(csrf()).session(session))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("account.last_admin"));

        assertThat(userRepository.findById(soleAdmin.getId()).orElseThrow().getStatus())
                .as("the account should be untouched")
                .isEqualTo(AccountStatus.ACTIVE);
    }

    @Test
    @DisplayName("Closing an account is allowed once somebody else administers the organisation")
    void accountClosesOnceAnotherAdminExists() throws Exception {
        AppUser leaving = fixtures.volunteer("leaving-admin-" + UUID.randomUUID() + "@example.com");
        AppUser staying = fixtures.volunteer("staying-admin-" + UUID.randomUUID() + "@example.com");
        Organisation organisation = fixtures.verifiedOrganisation(
                "Two Admin Trust " + UUID.randomUUID().toString().substring(0, 8));
        fixtures.member(organisation, leaving, OrganisationRole.ADMIN);
        fixtures.member(organisation, staying, OrganisationRole.ADMIN);

        MockHttpSession session = signIn(leaving.getEmail());

        mockMvc.perform(delete("/api/profile").with(csrf()).session(session))
                .andExpect(status().isNoContent());

        assertThat(userRepository.findById(leaving.getId()).orElseThrow().getStatus())
                .isEqualTo(AccountStatus.DISABLED);
    }

    private MockHttpSession signIn(String email) throws Exception {
        MockHttpSession session = new MockHttpSession();
        mockMvc.perform(post("/api/auth/login").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("email", email, "password", TestDataFactory.PASSWORD))))
                .andExpect(status().isOk());
        return session;
    }
}
