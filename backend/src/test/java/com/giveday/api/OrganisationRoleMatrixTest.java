package com.giveday.api;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.Opportunity;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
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
import org.springframework.test.web.servlet.RequestBuilder;

import java.util.Map;
import java.util.UUID;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Who may do what to an organisation.
 *
 * <p>The existing authorisation tests cover the platform-administration boundary. This one
 * covers the boundary underneath it, which is the one an ordinary user can actually reach:
 * anonymous, a signed-in stranger, a member of a <em>different</em> organisation, an
 * ordinary member of this one, and one of its administrators.
 *
 * <p>The rule the code implements is that reading an organisation's own area needs
 * membership, and changing the organisation itself — its profile, its members, its
 * verification — needs the ADMIN organisation role. The cross-organisation row matters most:
 * it is the case where an identifier is guessed rather than a permission being missing.
 */
@AutoConfigureMockMvc
@Import(TestDataFactory.class)
class OrganisationRoleMatrixTest extends AbstractPostgresTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private TestDataFactory fixtures;

    private Organisation organisation;
    private Opportunity opportunity;
    private MockHttpSession anonymous;
    private MockHttpSession stranger;
    private MockHttpSession rivalAdmin;
    private MockHttpSession member;
    private MockHttpSession admin;

    private String unique(String prefix) {
        return prefix + "-" + UUID.randomUUID() + "@example.com";
    }

    private MockHttpSession signIn(AppUser user) throws Exception {
        MockHttpSession session = new MockHttpSession();
        mockMvc.perform(post("/api/auth/login").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("email", user.getEmail(), "password", TestDataFactory.PASSWORD))))
                .andExpect(status().isOk());
        return session;
    }

    @BeforeEach
    void setUp() throws Exception {
        organisation = fixtures.verifiedOrganisation("Matrix Trust");
        opportunity = fixtures.approvedOpportunity(organisation, "Matrix day");

        AppUser adminUser = fixtures.volunteer(unique("matrix-admin"));
        fixtures.member(organisation, adminUser, OrganisationRole.ADMIN);
        admin = signIn(adminUser);

        AppUser memberUser = fixtures.volunteer(unique("matrix-member"));
        fixtures.member(organisation, memberUser, OrganisationRole.MEMBER);
        member = signIn(memberUser);

        // A fully-fledged admin of a completely different organisation: the identifier-guessing
        // case, and the one a permission check keyed only on "is an organisation user" misses.
        Organisation rival = fixtures.verifiedOrganisation("Rival Trust");
        AppUser rivalUser = fixtures.volunteer(unique("matrix-rival"));
        fixtures.member(rival, rivalUser, OrganisationRole.ADMIN);
        rivalAdmin = signIn(rivalUser);

        stranger = signIn(fixtures.volunteer(unique("matrix-stranger")));
        anonymous = null;
    }

    /** Runs one request as one caller and asserts the status. */
    private void expect(RequestBuilder request, MockHttpSession session, int expected) throws Exception {
        mockMvc.perform(session == null ? request : ((org.springframework.test.web.servlet.request
                        .MockHttpServletRequestBuilder) request).session(session))
                .andExpect(status().is(expected));
    }

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder readMembers() {
        return get("/api/organisations/{id}/members", organisation.getId());
    }

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder readBookings() {
        return get("/api/organisations/{orgId}/bookings", organisation.getId());
    }

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder updateProfile()
            throws Exception {
        return put("/api/organisations/{id}", organisation.getId()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                // A complete, valid body. Bean Validation runs before the service's
                // authorisation check, so an incomplete one would be rejected as a 400 and
                // this test would be measuring validation rather than permissions.
                .content(objectMapper.writeValueAsString(Map.of(
                        "name", "Matrix Trust renamed",
                        "description", "Changed by the role matrix test",
                        "organisationType", "CHARITY",
                        "city", "Manchester",
                        "latitude", 53.4808,
                        "longitude", -2.2426)));
    }

    /**
     * Invites a real account. The endpoint adds an <em>existing</em> GiveDay user to the
     * organisation, so inviting an address nobody has registered is refused on those grounds
     * rather than on the caller's role.
     */
    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder inviteMember()
            throws Exception {
        AppUser invitee = fixtures.volunteer(unique("matrix-invitee"));
        return post("/api/organisations/{id}/members", organisation.getId()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                        "email", invitee.getEmail(), "orgRole", "MEMBER")));
    }

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
            submitForVerification(Organisation subject) {
        return post("/api/organisations/{id}/submit-verification", subject.getId()).with(csrf());
    }

    private final java.util.concurrent.atomic.AtomicInteger slotDay =
            new java.util.concurrent.atomic.AtomicInteger(40);

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder addSlot()
            throws Exception {
        return post("/api/opportunities/{id}/slots", opportunity.getId()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                        "date", java.time.LocalDate.now().plusDays(slotDay.getAndIncrement()).toString(),
                        "startTime", "10:00", "endTime", "14:00",
                        "capacity", 6, "minAttendance", 1, "waitlistEnabled", true)));
    }

    @Test
    @DisplayName("Reading an organisation's own area needs membership of it")
    void readingNeedsMembership() throws Exception {
        for (var request : java.util.List.of(readMembers(), readBookings())) {
            expect(request, anonymous, 401);
            expect(request, stranger, 403);
            expect(request, rivalAdmin, 403);

            // Both roles inside the organisation may read it.
            expect(request, member, 200);
            expect(request, admin, 200);
        }
    }

    @Test
    @DisplayName("Changing the organisation itself needs the ADMIN role, not merely membership")
    void changingTheOrganisationNeedsAdmin() throws Exception {
        expect(updateProfile(), anonymous, 401);
        expect(updateProfile(), stranger, 403);
        expect(updateProfile(), rivalAdmin, 403);

        // The distinction this test exists for: being inside the organisation is not enough
        // to rename it or change who belongs to it.
        expect(updateProfile(), member, 403);
        expect(updateProfile(), admin, 200);

        expect(inviteMember(), member, 403);
        expect(inviteMember(), admin, 201);

        // On a draft organisation, so the refusal is about the caller's role rather than the
        // organisation already being verified.
        Organisation draft = fixtures.organisation("Draft Trust",
                com.giveday.domain.OrganisationStatus.DRAFT, 53.4808, -2.2426, "Manchester");
        AppUser draftMember = fixtures.volunteer(unique("draft-member"));
        fixtures.member(draft, draftMember, OrganisationRole.MEMBER);
        expect(submitForVerification(draft), signIn(draftMember), 403);
    }

    @Test
    @DisplayName("Running an organisation's opportunities is open to any of its members")
    void runningOpportunitiesIsOpenToMembers() throws Exception {
        expect(addSlot(), anonymous, 401);
        expect(addSlot(), stranger, 403);

        // The case worth stating plainly: an admin of another organisation has every
        // permission that matters — within their own organisation.
        expect(addSlot(), rivalAdmin, 403);

        // Day-to-day work does not require the ADMIN role, so a coordinator can staff a
        // session without being able to rename the charity.
        expect(addSlot(), member, 201);
        expect(addSlot(), admin, 201);
    }
}
