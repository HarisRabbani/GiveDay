package com.giveday.api;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.Booking;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.Notification;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.ConversationParticipantRepository;
import com.giveday.repository.ConversationRepository;
import com.giveday.repository.MessageRepository;
import com.giveday.repository.NotificationRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.repository.UserBlockRepository;
import com.giveday.service.ConversationService;
import com.fasterxml.jackson.databind.JsonNode;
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

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@AutoConfigureMockMvc
@Import(TestDataFactory.class)
class ConversationIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private TestDataFactory factory;

    @Autowired
    private ConversationService conversationService;

    @Autowired
    private NotificationRepository notificationRepository;

    @Autowired
    private MessageRepository messageRepository;

    @Autowired
    private ConversationParticipantRepository participantRepository;

    @Autowired
    private ConversationRepository conversationRepository;

    @Autowired
    private UserBlockRepository blockRepository;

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

    @BeforeEach
    void clean() {
        notificationRepository.deleteAll();
        messageRepository.deleteAll();
        participantRepository.deleteAll();
        conversationRepository.deleteAll();
        blockRepository.deleteAll();
        bookingRepository.deleteAll();
        slotRepository.deleteAll();
        opportunityRepository.deleteAll();
        memberRepository.deleteAll();
        organisationRepository.deleteAll();
        userRepository.deleteAll();
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    private MockHttpSession login(String email) throws Exception {
        MockHttpSession session = new MockHttpSession();
        mockMvc.perform(post("/api/auth/login").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("email", email, "password", TestDataFactory.PASSWORD))))
                .andExpect(status().isOk());
        return session;
    }

    /** A verified organisation, its admin, an accepted booking and the volunteer who made it. */
    private record Scenario(AppUser volunteer, AppUser orgAdmin, Organisation organisation, Booking booking) {
    }

    private Scenario bookingScenario() throws Exception {
        AppUser volunteer = factory.volunteer("volunteer@example.com");
        AppUser orgAdmin = factory.volunteer("orgadmin@example.com");
        Organisation organisation = factory.verifiedOrganisation("Canal Trust");
        factory.member(organisation, orgAdmin, OrganisationRole.ADMIN);
        Opportunity opportunity = factory.approvedOpportunity(organisation, "Riverside Litter Pick");
        OpportunitySlot slot = factory.slot(opportunity, LocalDate.now().plusDays(7),
                LocalTime.of(10, 0), LocalTime.of(12, 0), 10);
        Booking booking = factory.booking(opportunity, slot, volunteer, 1, BookingStatus.ACCEPTED);
        return new Scenario(volunteer, orgAdmin, organisation, booking);
    }

    @Test
    @DisplayName("Both booking participants can read and post; an unrelated user gets 403")
    void participantsCanUseConversationStrangerCannot() throws Exception {
        Scenario scenario = bookingScenario();
        UUID conversationId = conversationService.startOrFindBookingConversation(scenario.booking().getId());

        factory.volunteer("stranger@example.com");
        MockHttpSession volunteerSession = login("volunteer@example.com");
        MockHttpSession orgSession = login("orgadmin@example.com");
        MockHttpSession strangerSession = login("stranger@example.com");

        mockMvc.perform(get("/api/conversations/" + conversationId).session(volunteerSession))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/conversations/" + conversationId).session(orgSession))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/conversations/" + conversationId).session(strangerSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/conversations/" + conversationId + "/messages").session(strangerSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/conversations/" + conversationId + "/messages").with(csrf())
                        .session(strangerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("body", "Let me in"))))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/conversations/" + conversationId + "/messages").with(csrf())
                        .session(volunteerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("body", "Looking forward to it!"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.body").value("Looking forward to it!"))
                .andExpect(jsonPath("$.mine").value(true));

        mockMvc.perform(get("/api/conversations/" + conversationId + "/messages").session(orgSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].body").value("Looking forward to it!"));
    }

    @Test
    @DisplayName("Posting a message notifies the recipient and increments their unread count")
    void postingNotifiesAndIncrementsUnread() throws Exception {
        Scenario scenario = bookingScenario();
        UUID conversationId = conversationService.startOrFindBookingConversation(scenario.booking().getId());

        MockHttpSession volunteerSession = login("volunteer@example.com");
        MockHttpSession orgSession = login("orgadmin@example.com");

        mockMvc.perform(post("/api/conversations/" + conversationId + "/messages").with(csrf())
                        .session(volunteerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("body", "Can I bring a friend?"))))
                .andExpect(status().isCreated());

        mockMvc.perform(get("/api/conversations/unread-count").session(orgSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(1));

        List<Notification> notifications = notificationRepository
                .findByUserIdOrderByCreatedAtDesc(scenario.orgAdmin().getId(),
                        org.springframework.data.domain.PageRequest.of(0, 10))
                .getContent();
        assertThat(notifications).hasSize(1);
        assertThat(notifications.get(0).getType()).isEqualTo("MESSAGE_RECEIVED");
        assertThat(notifications.get(0).getReadAt()).isNull();

        // Marking the conversation read clears the badge.
        mockMvc.perform(post("/api/conversations/" + conversationId + "/read").with(csrf()).session(orgSession))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/conversations/unread-count").session(orgSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(0));
    }

    @Test
    @DisplayName("A message body is stored and returned verbatim as text, never interpreted as HTML")
    void messageBodyIsNeverInterpretedAsHtml() throws Exception {
        Scenario scenario = bookingScenario();
        UUID conversationId = conversationService.startOrFindBookingConversation(scenario.booking().getId());
        MockHttpSession volunteerSession = login("volunteer@example.com");
        MockHttpSession orgSession = login("orgadmin@example.com");

        String payload = "<script>alert(1)</script>";
        String response = mockMvc.perform(post("/api/conversations/" + conversationId + "/messages").with(csrf())
                        .session(volunteerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("body", payload))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode node = objectMapper.readTree(response);
        assertThat(node.get("body").asText()).isEqualTo(payload);

        mockMvc.perform(get("/api/conversations/" + conversationId + "/messages").session(orgSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].body").value(payload));
    }

    @Test
    @DisplayName("Blocked users cannot message each other in either direction")
    void blockedUsersCannotMessage() throws Exception {
        Scenario scenario = bookingScenario();
        UUID conversationId = conversationService.startOrFindBookingConversation(scenario.booking().getId());
        MockHttpSession volunteerSession = login("volunteer@example.com");
        MockHttpSession orgSession = login("orgadmin@example.com");

        // The organisation admin blocks the volunteer.
        mockMvc.perform(post("/api/blocks").with(csrf()).session(orgSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("userId", scenario.volunteer().getId().toString()))))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/api/conversations/" + conversationId + "/messages").with(csrf())
                        .session(volunteerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("body", "Hello?"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("message.blocked"));

        mockMvc.perform(post("/api/conversations/" + conversationId + "/messages").with(csrf())
                        .session(orgSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("body", "Also blocked"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("message.blocked"));
    }

    @Test
    @DisplayName("A message over the length limit is rejected")
    void messageLengthLimitEnforced() throws Exception {
        Scenario scenario = bookingScenario();
        UUID conversationId = conversationService.startOrFindBookingConversation(scenario.booking().getId());
        MockHttpSession volunteerSession = login("volunteer@example.com");

        String tooLong = "a".repeat(4001);
        mockMvc.perform(post("/api/conversations/" + conversationId + "/messages").with(csrf())
                        .session(volunteerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("body", tooLong))))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("A sender can retract their own message; another participant cannot")
    void senderCanRetractTheirOwnMessage() throws Exception {
        Scenario scenario = bookingScenario();
        UUID conversationId = conversationService.startOrFindBookingConversation(scenario.booking().getId());

        MockHttpSession volunteerSession = login("volunteer@example.com");
        MockHttpSession orgSession = login("orgadmin@example.com");

        String created = mockMvc.perform(post("/api/conversations/" + conversationId + "/messages").with(csrf())
                        .session(volunteerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("body", "Sent in haste, regretted at leisure"))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID messageId = UUID.fromString(objectMapper.readTree(created).get("id").asText());

        // The other participant cannot erase someone else's words.
        mockMvc.perform(delete("/api/conversations/" + conversationId + "/messages/" + messageId)
                        .with(csrf()).session(orgSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/conversations/" + conversationId + "/messages").session(orgSession))
                .andExpect(status().isOk())
                .andExpect(content().string(org.hamcrest.Matchers.containsString("Sent in haste")));

        // The sender can.
        mockMvc.perform(delete("/api/conversations/" + conversationId + "/messages/" + messageId)
                        .with(csrf()).session(volunteerSession))
                .andExpect(status().isNoContent());

        // Hidden from everyone, including the sender — but the row survives, because the
        // conversation's history and any report that cites it must stay intact.
        mockMvc.perform(get("/api/conversations/" + conversationId + "/messages").session(orgSession))
                .andExpect(status().isOk())
                .andExpect(content().string(org.hamcrest.Matchers.not(
                        org.hamcrest.Matchers.containsString("Sent in haste"))));
        assertThat(messageRepository.findById(messageId)).isPresent();
        assertThat(messageRepository.findById(messageId).orElseThrow().getDeletedAt()).isNotNull();

        // Retracting twice changes nothing and is not an error.
        mockMvc.perform(delete("/api/conversations/" + conversationId + "/messages/" + messageId)
                        .with(csrf()).session(volunteerSession))
                .andExpect(status().isNoContent());
    }
}
