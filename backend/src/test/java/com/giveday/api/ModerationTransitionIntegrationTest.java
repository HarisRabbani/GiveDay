package com.giveday.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.domain.OrganisationStatus;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.ModerationActionRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A moderation decision is only meaningful on something submitted for moderation.
 *
 * <p>These endpoints used to accept any starting state, so approving a DRAFT published an
 * organisation's unfinished listing without them ever asking, and verifying a DRAFT
 * organisation granted the verified badge - and the right to publish - to one that had
 * submitted no evidence at all. Both also wrote an audit row describing a decision on a
 * submission that never happened.
 */
@AutoConfigureMockMvc
@Import(TestDataFactory.class)
class ModerationTransitionIntegrationTest extends AbstractPostgresTest {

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

    private MockHttpSession adminSession;
    private Organisation organisation;

    @BeforeEach
    void setUp() throws Exception {
        moderationActionRepository.deleteAll();
        slotRepository.deleteAll();
        opportunityRepository.deleteAll();
        memberRepository.deleteAll();
        organisationRepository.deleteAll();
        userRepository.deleteAll();

        AppUser admin = fixtures.admin("transition-admin@example.com");
        organisation = fixtures.verifiedOrganisation("Transition Trust");
        fixtures.member(organisation, fixtures.volunteer("transition-staff@example.com"),
                OrganisationRole.ADMIN);

        adminSession = signIn(admin.getEmail());
    }

    @Test
    @DisplayName("A draft opportunity cannot be approved, because it was never submitted")
    void draftOpportunityCannotBeApproved() throws Exception {
        Opportunity draft = draftOpportunity();

        mockMvc.perform(post("/api/admin/opportunities/" + draft.getId() + "/approve")
                        .with(csrf()).session(adminSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reason", "looks fine"))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("opportunity.not_pending_review"));

        // Still a private draft, and nothing was written to the audit trail.
        assertThat(opportunityRepository.findById(draft.getId()).orElseThrow().getModerationStatus())
                .isEqualTo(ModerationStatus.DRAFT);
        assertThat(moderationActionRepository.count()).isZero();
    }

    @Test
    @DisplayName("A draft opportunity cannot be rejected or sent back for changes either")
    void draftOpportunityCannotBeRejectedOrReturned() throws Exception {
        Opportunity draft = draftOpportunity();

        for (String action : new String[]{"reject", "request-changes"}) {
            mockMvc.perform(post("/api/admin/opportunities/" + draft.getId() + "/" + action)
                            .with(csrf()).session(adminSession)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of("reason", "not yet"))))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("opportunity.not_pending_review"));
        }
    }

    @Test
    @DisplayName("A submitted opportunity is still approved normally")
    void submittedOpportunityIsApproved() throws Exception {
        Opportunity submitted = fixtures.opportunity(organisation, "Submitted for review",
                TestDataFactory.OpportunityOptions.defaults()
                        .withStatus(ModerationStatus.PENDING_APPROVAL));
        fixtures.slot(submitted, LocalDate.now().plusDays(14), LocalTime.of(9, 0), LocalTime.of(15, 0), 8);

        mockMvc.perform(post("/api/admin/opportunities/" + submitted.getId() + "/approve")
                        .with(csrf()).session(adminSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reason", "approved"))))
                .andExpect(status().isOk());

        assertThat(opportunityRepository.findById(submitted.getId()).orElseThrow().getModerationStatus())
                .isEqualTo(ModerationStatus.APPROVED);
    }

    @Test
    @DisplayName("Suspending an approved opportunity is still allowed - it is a corrective action")
    void approvedOpportunityCanStillBeSuspended() throws Exception {
        Opportunity approved = fixtures.approvedOpportunity(organisation, "Live listing");
        fixtures.slot(approved, LocalDate.now().plusDays(14), LocalTime.of(9, 0), LocalTime.of(15, 0), 8);

        mockMvc.perform(post("/api/admin/opportunities/" + approved.getId() + "/suspend")
                        .with(csrf()).session(adminSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reason", "reported by a volunteer"))))
                .andExpect(status().isOk());

        assertThat(opportunityRepository.findById(approved.getId()).orElseThrow().getModerationStatus())
                .isEqualTo(ModerationStatus.SUSPENDED);
    }

    @Test
    @DisplayName("A draft organisation cannot be verified, because it never submitted for verification")
    void draftOrganisationCannotBeVerified() throws Exception {
        Organisation draft = fixtures.organisation("Unsubmitted Trust", OrganisationStatus.DRAFT,
                51.5, -0.1, "London");

        mockMvc.perform(post("/api/admin/organisations/" + draft.getId() + "/approve")
                        .with(csrf()).session(adminSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reason", "looks legitimate"))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("organisation.not_pending_verification"));

        Organisation stored = organisationRepository.findById(draft.getId()).orElseThrow();
        assertThat(stored.getStatus()).isEqualTo(OrganisationStatus.DRAFT);
        assertThat(stored.getVerifiedAt()).isNull();
    }

    @Test
    @DisplayName("An organisation awaiting verification is still approved normally")
    void pendingOrganisationIsVerified() throws Exception {
        Organisation pending = fixtures.organisation("Submitted Trust",
                OrganisationStatus.PENDING_VERIFICATION, 51.5, -0.1, "London");

        mockMvc.perform(post("/api/admin/organisations/" + pending.getId() + "/approve")
                        .with(csrf()).session(adminSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reason", "evidence checked"))))
                .andExpect(status().isOk());

        assertThat(organisationRepository.findById(pending.getId()).orElseThrow().getStatus())
                .isEqualTo(OrganisationStatus.VERIFIED);
    }

    private Opportunity draftOpportunity() {
        Opportunity draft = fixtures.opportunity(organisation, "Unfinished draft",
                TestDataFactory.OpportunityOptions.defaults().withStatus(ModerationStatus.DRAFT));
        fixtures.slot(draft, LocalDate.now().plusDays(14), LocalTime.of(9, 0), LocalTime.of(15, 0), 8);
        return draft;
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
