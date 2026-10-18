package com.giveday.api;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.ModerationActionRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The administration area is the most privileged surface in the application, so its
 * boundary is tested from the outside: anonymous and ordinary authenticated callers must
 * be refused on every route, and a decision must leave an audit trail.
 */
@AutoConfigureMockMvc
@Import(TestDataFactory.class)
class AdminAuthorisationIntegrationTest extends AbstractPostgresTest {

    private static final String PASSWORD = TestDataFactory.PASSWORD;

    /** A representative route from every admin area. */
    private static final String[] ADMIN_ROUTES = {
            "/api/admin/overview",
            "/api/admin/organisations",
            "/api/admin/opportunities",
            "/api/admin/availability-posts",
            "/api/admin/media",
            "/api/admin/reports",
            "/api/admin/reviews",
            "/api/admin/users",
            "/api/admin/audit",
    };

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private TestDataFactory fixtures;

    @Autowired
    private ModerationActionRepository moderationActionRepository;
    @Autowired
    private OpportunityRepository opportunityRepository;
    @Autowired
    private OpportunitySlotRepository slotRepository;
    @Autowired
    private OrganisationMemberRepository memberRepository;
    @Autowired
    private OrganisationRepository organisationRepository;
    @Autowired
    private AppUserRepository userRepository;

    private AppUser admin;
    private AppUser ordinaryUser;
    private Opportunity pending;

    @BeforeEach
    void setUp() {
        moderationActionRepository.deleteAll();
        slotRepository.deleteAll();
        opportunityRepository.deleteAll();
        memberRepository.deleteAll();
        organisationRepository.deleteAll();
        userRepository.deleteAll();

        admin = fixtures.admin("boundary-admin@example.com");
        ordinaryUser = fixtures.volunteer("boundary-user@example.com");

        Organisation organisation = fixtures.verifiedOrganisation("Moderated Trust");
        fixtures.member(organisation, fixtures.volunteer("mod-staff@example.com"), OrganisationRole.ADMIN);

        pending = fixtures.opportunity(organisation, "Awaiting approval",
                TestDataFactory.OpportunityOptions.defaults().withStatus(ModerationStatus.PENDING_APPROVAL));
        fixtures.slot(pending, LocalDate.now().plusDays(14), LocalTime.of(9, 0), LocalTime.of(15, 0), 8);
    }

    private MockHttpSession signIn(String email) throws Exception {
        MockHttpSession session = new MockHttpSession();
        mockMvc.perform(post("/api/auth/login").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("email", email, "password", PASSWORD))))
                .andExpect(status().isOk());
        return session;
    }

    @Test
    @DisplayName("Anonymous callers are refused on every admin route")
    void anonymousIsRefused() throws Exception {
        for (String route : ADMIN_ROUTES) {
            mockMvc.perform(get(route))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("unauthenticated"));
        }
    }

    @Test
    @DisplayName("An ordinary authenticated user is refused on every admin route")
    void ordinaryUserIsRefused() throws Exception {
        MockHttpSession session = signIn(ordinaryUser.getEmail());

        for (String route : ADMIN_ROUTES) {
            mockMvc.perform(get(route).session(session))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("forbidden"));
        }
    }

    @Test
    @DisplayName("An ordinary user cannot make a moderation decision")
    void ordinaryUserCannotModerate() throws Exception {
        MockHttpSession session = signIn(ordinaryUser.getEmail());

        mockMvc.perform(post("/api/admin/opportunities/" + pending.getId() + "/approve")
                        .with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden());

        assertThat(opportunityRepository.findById(pending.getId()).orElseThrow()
                .getModerationStatus()).isEqualTo(ModerationStatus.PENDING_APPROVAL);
        assertThat(moderationActionRepository.count()).isZero();
    }

    @Test
    @DisplayName("An administrator can approve, and the decision is audited")
    void adminCanApproveAndTheDecisionIsAudited() throws Exception {
        MockHttpSession session = signIn(admin.getEmail());

        mockMvc.perform(get("/api/admin/overview").session(session))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/admin/opportunities/" + pending.getId() + "/approve")
                        .with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reason", "Looks good"))))
                .andExpect(status().is2xxSuccessful());

        Opportunity approved = opportunityRepository.findById(pending.getId()).orElseThrow();
        assertThat(approved.getModerationStatus()).isEqualTo(ModerationStatus.APPROVED);
        assertThat(approved.getPublishedAt()).isNotNull();
        // Approval also asserts the availability is current.
        assertThat(approved.getLastAvailabilityConfirmedAt()).isNotNull();

        var audit = moderationActionRepository.findAll();
        assertThat(audit).hasSize(1);
        assertThat(audit.get(0).getEntityType()).isEqualTo("OPPORTUNITY");
        assertThat(audit.get(0).getEntityId()).isEqualTo(pending.getId());
        assertThat(audit.get(0).getPreviousState()).isEqualTo("PENDING_APPROVAL");
        assertThat(audit.get(0).getNewState()).isEqualTo("APPROVED");
        assertThat(audit.get(0).getAdmin().getId()).isEqualTo(admin.getId());
    }

    @Test
    @DisplayName("A reason is required to reject, and optional to approve")
    void reasonIsRequiredForNegativeDecisions() throws Exception {
        MockHttpSession session = signIn(admin.getEmail());

        mockMvc.perform(post("/api/admin/opportunities/" + pending.getId() + "/reject")
                        .with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().is4xxClientError());

        assertThat(opportunityRepository.findById(pending.getId()).orElseThrow()
                .getModerationStatus())
                .as("a rejected decision without a reason must not take effect")
                .isEqualTo(ModerationStatus.PENDING_APPROVAL);

        // Approving without a reason is allowed.
        mockMvc.perform(post("/api/admin/opportunities/" + pending.getId() + "/approve")
                        .with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().is2xxSuccessful());
    }

    @Test
    @DisplayName("An administrator cannot suspend their own account")
    void adminCannotSuspendThemselves() throws Exception {
        MockHttpSession session = signIn(admin.getEmail());

        mockMvc.perform(post("/api/admin/users/" + admin.getId() + "/suspend")
                        .with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reason", "Oops"))))
                .andExpect(status().is4xxClientError());

        assertThat(userRepository.findById(admin.getId()).orElseThrow().getStatus())
                .isEqualTo(com.giveday.domain.AccountStatus.ACTIVE);
    }

    @Test
    @DisplayName("A pending opportunity is invisible to the public until it is approved")
    void pendingOpportunityIsNotPubliclyVisible() throws Exception {
        mockMvc.perform(get("/api/opportunities/" + pending.getId()))
                .andExpect(status().isNotFound());

        MockHttpSession session = signIn(admin.getEmail());
        mockMvc.perform(post("/api/admin/opportunities/" + pending.getId() + "/approve")
                        .with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().is2xxSuccessful());

        mockMvc.perform(get("/api/opportunities/" + pending.getId()))
                .andExpect(status().isOk());
    }
}
