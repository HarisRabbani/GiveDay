package com.giveday.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.jayway.jsonpath.JsonPath;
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
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * {@code bookable} is a promise to the caller, and the booking endpoint has to keep it.
 *
 * <p>It used to be computed from status, date and remaining capacity alone, ignoring the
 * organisation's minimum notice period - so a date inside that window was advertised as
 * bookable, offered as a selectable option in the UI, and then refused with 422 the moment
 * the volunteer submitted. The property asserted here is simply that the two agree.
 */
@AutoConfigureMockMvc
@Import(TestDataFactory.class)
class SlotBookabilityIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private TestDataFactory fixtures;

    @Autowired
    private BookingRepository bookingRepository;
    @Autowired
    private OpportunitySlotRepository slotRepository;
    @Autowired
    private OpportunityRepository opportunityRepository;
    @Autowired
    private OrganisationMemberRepository memberRepository;
    @Autowired
    private OrganisationRepository organisationRepository;
    @Autowired
    private AppUserRepository userRepository;

    private static final int NOTICE_DAYS = 3;

    private Opportunity opportunity;
    private MockHttpSession volunteerSession;

    @BeforeEach
    void setUp() throws Exception {
        bookingRepository.deleteAll();
        slotRepository.deleteAll();
        opportunityRepository.deleteAll();
        memberRepository.deleteAll();
        organisationRepository.deleteAll();
        userRepository.deleteAll();

        Organisation organisation = fixtures.verifiedOrganisation("Notice Period Trust");
        fixtures.member(organisation, fixtures.volunteer("notice-staff@example.com"),
                OrganisationRole.ADMIN);

        opportunity = fixtures.opportunity(organisation, "Needs three days notice",
                TestDataFactory.OpportunityOptions.defaults().withNoticeDays(NOTICE_DAYS));

        AppUser volunteer = fixtures.volunteer("notice-volunteer@example.com");
        volunteerSession = signIn(volunteer.getEmail());
    }

    @Test
    @DisplayName("A date inside the notice window is reported as not bookable, with the reason why")
    void slotInsideTheNoticeWindowIsNotBookable() throws Exception {
        // Tomorrow, against a three-day notice period.
        fixtures.slot(opportunity, LocalDate.now().plusDays(1), LocalTime.of(9, 0), LocalTime.of(14, 0), 10);

        mockMvc.perform(get("/api/opportunities/" + opportunity.getId() + "/slots"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].bookable").value(false))
                .andExpect(jsonPath("$[0].notBookableReason").value("TOO_SOON"))
                // Not "full": there is plenty of room, it is simply too late to ask.
                .andExpect(jsonPath("$[0].remainingCapacity").value(10));
    }

    @Test
    @DisplayName("A date beyond the notice window is bookable and carries no reason")
    void slotBeyondTheNoticeWindowIsBookable() throws Exception {
        fixtures.slot(opportunity, LocalDate.now().plusDays(NOTICE_DAYS + 5),
                LocalTime.of(9, 0), LocalTime.of(14, 0), 10);

        mockMvc.perform(get("/api/opportunities/" + opportunity.getId() + "/slots"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].bookable").value(true))
                .andExpect(jsonPath("$[0].notBookableReason").doesNotExist());
    }

    @Test
    @DisplayName("Every slot reported as bookable can actually be booked")
    void everyBookableSlotCanBeBooked() throws Exception {
        // A spread either side of the notice boundary, including the boundary itself.
        for (int days : new int[]{1, 2, NOTICE_DAYS, NOTICE_DAYS + 1, 10}) {
            fixtures.slot(opportunity, LocalDate.now().plusDays(days),
                    LocalTime.of(9, 0), LocalTime.of(14, 0), 10);
        }

        String body = mockMvc.perform(get("/api/opportunities/" + opportunity.getId() + "/slots"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();

        List<String> ids = JsonPath.read(body, "$[?(@.bookable == true)].id");
        assertThat(ids)
                .as("the fixture should produce some bookable dates, or this test proves nothing")
                .isNotEmpty();

        // One volunteer may hold only one live booking per date, so each attempt uses a
        // fresh account - the point here is the slot, not the duplicate guard.
        int i = 0;
        for (String slotId : ids) {
            MockHttpSession session = signIn(
                    fixtures.volunteer("bookable-" + (i++) + "@example.com").getEmail());

            mockMvc.perform(post("/api/bookings").with(csrf()).session(session)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "opportunityId", opportunity.getId().toString(),
                                    "slotId", slotId,
                                    "partySize", 1))))
                    .andExpect(status().isCreated());
        }
    }

    @Test
    @DisplayName("A slot the API refuses to advertise is also refused by the booking endpoint")
    void aSlotInsideTheNoticeWindowIsRefusedOnBooking() throws Exception {
        OpportunitySlot tooSoon = fixtures.slot(opportunity, LocalDate.now().plusDays(1),
                LocalTime.of(9, 0), LocalTime.of(14, 0), 10);

        mockMvc.perform(post("/api/bookings").with(csrf()).session(volunteerSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "opportunityId", opportunity.getId().toString(),
                                "slotId", tooSoon.getId().toString(),
                                "partySize", 1))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("booking.notice_period"));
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
