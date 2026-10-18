package com.giveday.api;

import com.giveday.AbstractPostgresTest;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.OrganisationType;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@AutoConfigureMockMvc
class OrganisationIntegrationTest extends AbstractPostgresTest {

    private static final String PASSWORD = "CorrectHorse123!";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private OrganisationRepository organisationRepository;

    @Autowired
    private OrganisationMemberRepository memberRepository;

    @Autowired
    private AppUserRepository userRepository;

    @BeforeEach
    void clean() {
        memberRepository.deleteAll();
        organisationRepository.deleteAll();
        userRepository.deleteAll();
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    private MockHttpSession signUpAndIn(String email) throws Exception {
        mockMvc.perform(post("/api/auth/register").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("email", email, "password", PASSWORD,
                                "displayName", email.split("@")[0]))))
                .andExpect(status().isCreated());

        MockHttpSession session = new MockHttpSession();
        mockMvc.perform(post("/api/auth/login").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("email", email, "password", PASSWORD))))
                .andExpect(status().isOk());
        return session;
    }

    private UUID createOrganisation(MockHttpSession session, String name) throws Exception {
        String body = mockMvc.perform(post("/api/organisations").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("name", name, "description", "We do good things locally."))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode node = objectMapper.readTree(body);
        return UUID.fromString(node.get("id").asText());
    }

    /** A complete profile, so submit-for-verification has everything it needs. */
    private Map<String, Object> completeProfile(String name) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("description", "A community organisation running practical volunteering days.");
        body.put("website", "https://example.org");
        body.put("organisationType", OrganisationType.CHARITY.name());
        body.put("charityNumber", "1234567");
        body.put("publicEmail", "hello@example.org");
        body.put("publicTelephone", "0161 000 0000");
        body.put("showPublicEmail", true);
        body.put("showPublicTelephone", false);
        body.put("addressLine1", "1 Example Street");
        body.put("city", "Manchester");
        body.put("postcode", "M1 1AA");
        body.put("latitude", 53.4808);
        body.put("longitude", -2.2426);
        return body;
    }

    @Test
    @DisplayName("Creating an organisation makes the creator its administrator")
    void createMakesCreatorAdmin() throws Exception {
        MockHttpSession session = signUpAndIn("founder@example.com");
        UUID id = createOrganisation(session, "Canal Trust");

        mockMvc.perform(get("/api/organisations/mine").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(id.toString()))
                .andExpect(jsonPath("$[0].callerRole").value("ADMIN"));

        // The creator also gains the ORGANISATION platform role.
        mockMvc.perform(get("/api/auth/me").session(session))
                .andExpect(jsonPath("$.roles", org.hamcrest.Matchers.hasItem("ORGANISATION")))
                .andExpect(jsonPath("$.organisations[0].verified").value(false));
    }

    @Test
    @DisplayName("A non-member cannot read or edit another organisation")
    void nonMemberIsRefused() throws Exception {
        MockHttpSession owner = signUpAndIn("owner@example.com");
        UUID id = createOrganisation(owner, "Owner Org");

        MockHttpSession stranger = signUpAndIn("stranger@example.com");

        mockMvc.perform(get("/api/organisations/" + id).session(stranger))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("forbidden"));

        mockMvc.perform(put("/api/organisations/" + id).with(csrf()).session(stranger)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(completeProfile("Hijacked"))))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/organisations/" + id + "/submit-verification")
                        .with(csrf()).session(stranger))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("A draft organisation is not publicly visible")
    void draftIsNotPublic() throws Exception {
        MockHttpSession owner = signUpAndIn("draft@example.com");
        UUID id = createOrganisation(owner, "Draft Org");

        // Anonymous callers are told it does not exist, not that it is unapproved.
        mockMvc.perform(get("/api/organisations/" + id + "/public"))
                .andExpect(status().isNotFound());

        // Its own member may preview it.
        mockMvc.perform(get("/api/organisations/" + id + "/public").session(owner))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Submitting for verification requires a usable profile and moves to PENDING_VERIFICATION")
    void submitForVerification() throws Exception {
        MockHttpSession owner = signUpAndIn("submit@example.com");
        UUID id = createOrganisation(owner, "Submit Org");

        // An organisation with no contact details or location is not submittable.
        mockMvc.perform(post("/api/organisations/" + id + "/submit-verification").with(csrf()).session(owner))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("organisation.incomplete"));

        mockMvc.perform(put("/api/organisations/" + id).with(csrf()).session(owner)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(completeProfile("Submit Org"))))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/organisations/" + id + "/submit-verification").with(csrf()).session(owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING_VERIFICATION"));

        // Submitting twice from PENDING_VERIFICATION is rejected.
        mockMvc.perform(post("/api/organisations/" + id + "/submit-verification").with(csrf()).session(owner))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("organisation.not_submittable"));
    }

    @Test
    @DisplayName("A verified organisation appears publicly and in the directory")
    void verifiedIsPublic() throws Exception {
        MockHttpSession owner = signUpAndIn("verified@example.com");
        UUID id = createOrganisation(owner, "Verified Org");
        mockMvc.perform(put("/api/organisations/" + id).with(csrf()).session(owner)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(completeProfile("Verified Org"))))
                .andExpect(status().isOk());
        markVerified(id);

        mockMvc.perform(get("/api/organisations/" + id + "/public"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Verified Org"))
                // showPublicEmail is true, showPublicTelephone is false.
                .andExpect(jsonPath("$.publicEmail").value("hello@example.org"))
                .andExpect(jsonPath("$.publicTelephone").doesNotExist());

        mockMvc.perform(get("/api/organisations").param("q", "Verified"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalItems").value(1))
                .andExpect(jsonPath("$.items[0].name").value("Verified Org"));
    }

    @Test
    @DisplayName("The last active administrator cannot be demoted or removed")
    void lastAdminIsProtected() throws Exception {
        MockHttpSession owner = signUpAndIn("lastadmin@example.com");
        UUID id = createOrganisation(owner, "Solo Org");

        String membersBody = mockMvc.perform(get("/api/organisations/" + id + "/members").session(owner))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        UUID memberId = UUID.fromString(objectMapper.readTree(membersBody)
                .get("items").get(0).get("id").asText());

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .patch("/api/organisations/" + id + "/members/" + memberId)
                        .with(csrf()).session(owner)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("orgRole", "MEMBER"))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("member.last_admin"));

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .delete("/api/organisations/" + id + "/members/" + memberId)
                        .with(csrf()).session(owner))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("member.last_admin"));
    }

    @Test
    @DisplayName("Slugs stay unique when two organisations share a name")
    void slugsAreUnique() throws Exception {
        MockHttpSession first = signUpAndIn("slug1@example.com");
        MockHttpSession second = signUpAndIn("slug2@example.com");

        UUID a = createOrganisation(first, "Green Futures");
        UUID b = createOrganisation(second, "Green Futures");

        String slugA = organisationRepository.findById(a).orElseThrow().getSlug();
        String slugB = organisationRepository.findById(b).orElseThrow().getSlug();
        assertThat(slugA).isEqualTo("green-futures");
        assertThat(slugB).isNotEqualTo(slugA);
    }

    @Test
    @DisplayName("Anonymous callers cannot create an organisation")
    void createRequiresAuthentication() throws Exception {
        mockMvc.perform(post("/api/organisations").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("name", "Anon Org"))))
                .andExpect(status().isUnauthorized());
    }

    @Transactional
    protected void markVerified(UUID organisationId) {
        Organisation organisation = organisationRepository.findById(organisationId).orElseThrow();
        organisation.setStatus(OrganisationStatus.VERIFIED);
        organisation.setVerifiedAt(java.time.Instant.now());
        organisationRepository.save(organisation);
    }
}
