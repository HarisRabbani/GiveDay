package com.giveday.admin;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.ModerationActionType;
import com.giveday.domain.PlatformRole;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.ModerationActionRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Granting and revoking platform roles.
 *
 * <p>This is the one administrative action that can lock everybody out of the administration
 * area, so the tests below care less about the happy path than about the two ways it could
 * leave the platform with nobody able to moderate it.
 */
@AutoConfigureMockMvc
@Import(TestDataFactory.class)
class AdminRoleManagementIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private TestDataFactory fixtures;
    @Autowired
    private AppUserRepository userRepository;
    @Autowired
    private ModerationActionRepository actionRepository;
    @Autowired
    private org.springframework.transaction.support.TransactionTemplate transactions;

    private String unique(String prefix) {
        return prefix + "-" + UUID.randomUUID() + "@example.com";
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

    private String changeRole(MockHttpSession session, UUID userId, PlatformRole role,
                              boolean grant, int expectedStatus) throws Exception {
        return mockMvc.perform(patch("/api/admin/users/{id}/roles", userId).with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "role", role.name(), "grant", grant, "reason", "Covered by a test"))))
                .andExpect(status().is(expectedStatus))
                .andReturn().getResponse().getContentAsString();
    }

    /** The roles an administrator sees for an account, read back through the admin API. */
    private String rolesOf(MockHttpSession session, UUID userId) throws Exception {
        return mockMvc.perform(get("/api/admin/users/{id}", userId).session(session))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
    }

    @Test
    @DisplayName("An administrator can grant a role, and the decision reaches the audit trail")
    void grantingARoleIsRecorded() throws Exception {
        AppUser admin = fixtures.admin(unique("role-admin"));
        AppUser subject = fixtures.volunteer(unique("role-subject"));
        MockHttpSession session = signIn(admin.getEmail());

        String body = changeRole(session, subject.getId(), PlatformRole.ORGANISATION, true, 200);
        assertThat(body).contains("ORGANISATION");
        assertThat(rolesOf(session, subject.getId())).contains("ORGANISATION");

        // A privileged action that leaves no trace is not accountable.
        assertThat(actionRepository.findAll().stream()
                .filter(a -> a.getEntityId().equals(subject.getId()))
                .filter(a -> a.getAction() == ModerationActionType.GRANT_ROLE))
                .isNotEmpty();
    }

    @Test
    @DisplayName("An administrator can revoke a role they granted")
    void revokingARoleIsRecorded() throws Exception {
        AppUser admin = fixtures.admin(unique("revoke-admin"));
        AppUser subject = fixtures.volunteer(unique("revoke-subject"));
        MockHttpSession session = signIn(admin.getEmail());

        changeRole(session, subject.getId(), PlatformRole.ORGANISATION, true, 200);
        String body = changeRole(session, subject.getId(), PlatformRole.ORGANISATION, false, 200);
        assertThat(body).doesNotContain("ORGANISATION");
        assertThat(actionRepository.findAll().stream()
                .filter(a -> a.getEntityId().equals(subject.getId()))
                .filter(a -> a.getAction() == ModerationActionType.REVOKE_ROLE))
                .isNotEmpty();
    }

    @Test
    @DisplayName("A change that would alter nothing is reported rather than silently accepted")
    void redundantChangeIsRefused() throws Exception {
        AppUser admin = fixtures.admin(unique("redundant-admin"));
        AppUser subject = fixtures.volunteer(unique("redundant-subject"));
        MockHttpSession session = signIn(admin.getEmail());

        // The subject is already a volunteer, and is not an organisation.
        changeRole(session, subject.getId(), PlatformRole.VOLUNTEER, true, 409);
        changeRole(session, subject.getId(), PlatformRole.ORGANISATION, false, 409);
    }

    @Test
    @DisplayName("An administrator cannot remove their own administrator role")
    void selfDemotionIsRefused() throws Exception {
        AppUser admin = fixtures.admin(unique("self-demote"));
        // A second administrator exists, so this is refused for being self-demotion rather
        // than for being the last administrator.
        fixtures.admin(unique("other-admin"));
        MockHttpSession session = signIn(admin.getEmail());

        changeRole(session, admin.getId(), PlatformRole.PLATFORM_ADMIN, false, 409);
        assertThat(rolesOf(session, admin.getId())).contains("PLATFORM_ADMIN");
    }

    @Test
    @DisplayName("The last administrator's role cannot be revoked, even by another administrator")
    void theLastAdministratorCannotBeRemoved() throws Exception {
        // The Spring context — and so the database — is shared across this class, and there
        // is no rollback, so earlier tests leave administrators behind. Start from a known
        // count. The work happens inside a transaction because `platformRoles` is lazy.
        transactions.executeWithoutResult(status ->
                userRepository.findAll().forEach(user -> {
                    if (user.getPlatformRoles().remove(PlatformRole.PLATFORM_ADMIN)) {
                        userRepository.save(user);
                    }
                }));

        AppUser first = fixtures.admin(unique("last-admin-a"));
        AppUser second = fixtures.admin(unique("last-admin-b"));
        MockHttpSession session = signIn(first.getEmail());

        // Two administrators: removing one is allowed.
        changeRole(session, second.getId(), PlatformRole.PLATFORM_ADMIN, false, 200);
        assertThat(userRepository.countByPlatformRole(PlatformRole.PLATFORM_ADMIN)).isEqualTo(1);

        // One left: the platform must not be able to lose its last administrator. The only
        // remaining administrator is the caller, so this also re-proves self-demotion is shut.
        changeRole(session, first.getId(), PlatformRole.PLATFORM_ADMIN, false, 409);
        assertThat(userRepository.countByPlatformRole(PlatformRole.PLATFORM_ADMIN)).isEqualTo(1);
    }

    @Test
    @DisplayName("Role management is closed to everyone but a platform administrator")
    void roleManagementIsAdminOnly() throws Exception {
        AppUser volunteer = fixtures.volunteer(unique("role-outsider"));
        AppUser subject = fixtures.volunteer(unique("role-target"));

        // Anonymous.
        mockMvc.perform(patch("/api/admin/users/{id}/roles", subject.getId()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "role", "PLATFORM_ADMIN", "grant", true))))
                .andExpect(status().isUnauthorized());

        // Signed in, but not an administrator — the obvious privilege-escalation attempt.
        changeRole(signIn(volunteer.getEmail()), subject.getId(), PlatformRole.PLATFORM_ADMIN, true, 403);

        // The refusal must have prevented the change, not merely reported one.
        AppUser realAdmin = fixtures.admin(unique("role-checker"));
        assertThat(rolesOf(signIn(realAdmin.getEmail()), subject.getId()))
                .doesNotContain("PLATFORM_ADMIN");
    }
}
