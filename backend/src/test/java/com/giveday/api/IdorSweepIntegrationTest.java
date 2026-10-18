package com.giveday.api;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.AvailabilityPostType;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.BudgetPreference;
import com.giveday.domain.ContactPreference;
import com.giveday.domain.CostType;
import com.giveday.domain.EnvironmentPreference;
import com.giveday.domain.EnvironmentType;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.domain.PhysicalPreference;
import com.giveday.domain.ScheduleType;
import com.giveday.dto.AvailabilityPostRequest;
import com.giveday.dto.OpportunityDetailsRequest;
import com.giveday.dto.OpportunityUpdateRequest;
import com.giveday.dto.SavedSearchRequest;
import com.giveday.dto.SlotCreateRequest;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.AvailabilityPostRepository;
import com.giveday.repository.AvailabilityPostSkillRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.ConversationParticipantRepository;
import com.giveday.repository.ConversationRepository;
import com.giveday.repository.FavouriteOpportunityRepository;
import com.giveday.repository.FavouriteOrganisationRepository;
import com.giveday.repository.MessageRepository;
import com.giveday.repository.NotificationRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.repository.SavedSearchRepository;
import com.giveday.service.ConversationService;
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

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A sweep across the object types that carry an owner or an organisation: for each one, a
 * party with no relationship to the object tries to read it and to mutate it by guessing
 * or being handed its id, exactly as an attacker with a valid session but no legitimate
 * business with the object would.
 *
 * <p>Every one of these must come back 403 or 404. Anything else — a 200, or a body that
 * contains the other party's data — is an insecure direct object reference and is treated
 * as a defect in the production code, not something this test papers over.
 */
@AutoConfigureMockMvc
@Import(TestDataFactory.class)
class IdorSweepIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private TestDataFactory fixtures;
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
    private FavouriteOpportunityRepository favouriteOpportunityRepository;
    @Autowired
    private FavouriteOrganisationRepository favouriteOrganisationRepository;
    @Autowired
    private SavedSearchRepository savedSearchRepository;
    @Autowired
    private AvailabilityPostSkillRepository availabilityPostSkillRepository;
    @Autowired
    private AvailabilityPostRepository availabilityPostRepository;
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

    private AppUser volunteerA;
    private AppUser volunteerB;
    private AppUser adminA;
    private AppUser adminB;
    private Organisation organisationA;
    private Organisation organisationB;

    @BeforeEach
    void setUp() {
        notificationRepository.deleteAll();
        messageRepository.deleteAll();
        participantRepository.deleteAll();
        conversationRepository.deleteAll();
        favouriteOpportunityRepository.deleteAll();
        favouriteOrganisationRepository.deleteAll();
        savedSearchRepository.deleteAll();
        availabilityPostSkillRepository.deleteAll();
        availabilityPostRepository.deleteAll();
        bookingRepository.deleteAll();
        slotRepository.deleteAll();
        opportunityRepository.deleteAll();
        memberRepository.deleteAll();
        organisationRepository.deleteAll();
        userRepository.deleteAll();

        // Two volunteers who have never dealt with each other, and two organisations that
        // are strangers to one another, is the minimum needed to prove every boundary.
        volunteerA = fixtures.volunteer("volunteer-a@example.com");
        volunteerB = fixtures.volunteer("volunteer-b@example.com");
        adminA = fixtures.volunteer("admin-a@example.com");
        adminB = fixtures.volunteer("admin-b@example.com");
        organisationA = fixtures.verifiedOrganisation("Riverside Trust");
        organisationB = fixtures.verifiedOrganisation("Hilltop Trust");
        fixtures.member(organisationA, adminA, OrganisationRole.ADMIN);
        fixtures.member(organisationB, adminB, OrganisationRole.ADMIN);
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

    private UUID readId(org.springframework.test.web.servlet.MvcResult result) throws Exception {
        return UUID.fromString(objectMapper.readTree(result.getResponse().getContentAsString())
                .get("id").asText());
    }

    // ------------------------------------------------------------------ bookings

    @Test
    @DisplayName("A pending booking cannot be read or withdrawn by anyone but its organiser")
    void pendingBookingIsScopedToItsOrganiser() throws Exception {
        Opportunity opportunity = fixtures.approvedOpportunity(organisationA, "Riverbank clean-up");
        OpportunitySlot slot = fixtures.slot(opportunity, LocalDate.now().plusDays(14),
                LocalTime.of(9, 0), LocalTime.of(12, 0), 10);
        var booking = fixtures.booking(opportunity, slot, volunteerA, 1, BookingStatus.REQUESTED);

        MockHttpSession strangerSession = login(volunteerB.getEmail());

        mockMvc.perform(get("/api/bookings/" + booking.getId()).session(strangerSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/bookings/" + booking.getId() + "/withdraw")
                        .with(csrf()).session(strangerSession))
                .andExpect(status().isForbidden());

        assertThat(bookingRepository.findById(booking.getId()).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.REQUESTED);
    }

    @Test
    @DisplayName("A confirmed booking cannot be read or cancelled by anyone outside it")
    void confirmedBookingIsScopedToItsParticipants() throws Exception {
        Opportunity opportunity = fixtures.approvedOpportunity(organisationA, "Community garden day");
        OpportunitySlot slot = fixtures.slot(opportunity, LocalDate.now().plusDays(14),
                LocalTime.of(9, 0), LocalTime.of(12, 0), 10);
        var booking = fixtures.booking(opportunity, slot, volunteerA, 1, BookingStatus.ACCEPTED);

        MockHttpSession strangerSession = login(volunteerB.getEmail());
        MockHttpSession rivalOrgSession = login(adminB.getEmail());

        mockMvc.perform(get("/api/bookings/" + booking.getId()).session(strangerSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/bookings/" + booking.getId()).session(rivalOrgSession))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/bookings/" + booking.getId() + "/cancel").with(csrf())
                        .session(strangerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("cancellationReason", "Not mine to cancel"))))
                .andExpect(status().isForbidden());

        assertThat(bookingRepository.findById(booking.getId()).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.ACCEPTED);
    }

    // ------------------------------------------------------------------ conversations

    @Test
    @DisplayName("A conversation and its messages are invisible to anyone who is not a participant")
    void conversationAndMessagesAreScopedToParticipants() throws Exception {
        Opportunity opportunity = fixtures.approvedOpportunity(organisationA, "Foodbank sort");
        OpportunitySlot slot = fixtures.slot(opportunity, LocalDate.now().plusDays(10),
                LocalTime.of(9, 0), LocalTime.of(12, 0), 10);
        var booking = fixtures.booking(opportunity, slot, volunteerA, 1, BookingStatus.ACCEPTED);
        UUID conversationId = conversationService.startOrFindBookingConversation(booking.getId());

        MockHttpSession strangerSession = login(volunteerB.getEmail());
        MockHttpSession rivalOrgSession = login(adminB.getEmail());

        mockMvc.perform(get("/api/conversations/" + conversationId).session(strangerSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/conversations/" + conversationId).session(rivalOrgSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/conversations/" + conversationId + "/messages").session(strangerSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/conversations/" + conversationId + "/messages").with(csrf())
                        .session(strangerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("body", "Let me in"))))
                .andExpect(status().isForbidden());

        assertThat(messageRepository.findByConversationIdAndDeletedAtIsNullOrderByCreatedAtDesc(conversationId,
                org.springframework.data.domain.PageRequest.of(0, 10)).getContent()).isEmpty();
    }

    // ------------------------------------------------------------------ availability posts

    @Test
    @DisplayName("A volunteer's draft availability post cannot be read, edited, submitted or deleted by anyone else")
    void availabilityPostIsScopedToItsCreator() throws Exception {
        MockHttpSession ownerSession = login(volunteerA.getEmail());
        MockHttpSession strangerSession = login(volunteerB.getEmail());

        var createResult = mockMvc.perform(post("/api/availability-posts").with(csrf())
                        .session(ownerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(validAvailabilityPostRequest())))
                .andExpect(status().isCreated())
                .andReturn();
        UUID postId = readId(createResult);

        // The post is still a DRAFT, so a non-owner is told it does not exist at all
        // rather than that it is forbidden - existence itself is not disclosed.
        mockMvc.perform(get("/api/availability-posts/" + postId).session(strangerSession))
                .andExpect(status().isNotFound());
        mockMvc.perform(put("/api/availability-posts/" + postId).with(csrf())
                        .session(strangerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(validAvailabilityPostRequest())))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/availability-posts/" + postId + "/submit")
                        .with(csrf()).session(strangerSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/availability-posts/" + postId).with(csrf())
                        .session(strangerSession))
                .andExpect(status().isForbidden());

        assertThat(availabilityPostRepository.findById(postId).orElseThrow().getStatus().name())
                .isEqualTo("DRAFT");
    }

    // ------------------------------------------------------------------ organisations

    @Test
    @DisplayName("An organisation's private profile and member list are invisible to a non-member")
    void organisationProfileAndMembersAreScopedToMembers() throws Exception {
        MockHttpSession rivalOrgSession = login(adminB.getEmail());

        mockMvc.perform(get("/api/organisations/" + organisationA.getId()).session(rivalOrgSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/organisations/" + organisationA.getId() + "/members")
                        .session(rivalOrgSession))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("An organisation's booking list is invisible to a different organisation's admin")
    void organisationBookingsListIsScopedToItsOwnOrganisation() throws Exception {
        Opportunity opportunity = fixtures.approvedOpportunity(organisationA, "Beach clean");
        OpportunitySlot slot = fixtures.slot(opportunity, LocalDate.now().plusDays(14),
                LocalTime.of(9, 0), LocalTime.of(12, 0), 10);
        fixtures.booking(opportunity, slot, volunteerA, 1, BookingStatus.ACCEPTED);

        MockHttpSession rivalOrgSession = login(adminB.getEmail());

        mockMvc.perform(get("/api/organisations/" + organisationA.getId() + "/bookings")
                        .session(rivalOrgSession))
                .andExpect(status().isForbidden());
    }

    // ------------------------------------------------------------------ saved searches

    @Test
    @DisplayName("A saved search cannot be read, changed, run or deleted by anyone but its owner")
    void savedSearchIsScopedToItsOwner() throws Exception {
        MockHttpSession ownerSession = login(volunteerA.getEmail());
        MockHttpSession strangerSession = login(volunteerB.getEmail());

        var createResult = mockMvc.perform(post("/api/saved-searches").with(csrf())
                        .session(ownerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(validSavedSearchRequest())))
                .andExpect(status().isCreated())
                .andReturn();
        UUID searchId = readId(createResult);

        mockMvc.perform(get("/api/saved-searches/" + searchId).session(strangerSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(put("/api/saved-searches/" + searchId).with(csrf())
                        .session(strangerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(validSavedSearchRequest())))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/saved-searches/" + searchId + "/run")
                        .session(strangerSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/saved-searches/" + searchId).with(csrf())
                        .session(strangerSession))
                .andExpect(status().isForbidden());

        assertThat(savedSearchRepository.findById(searchId)).isPresent();
    }

    // ------------------------------------------------------------------ favourites

    @Test
    @DisplayName("Unfavouriting is scoped to the caller's own favourite and cannot remove someone else's")
    void favouriteRemovalCannotAffectAnotherUsersFavourite() throws Exception {
        Opportunity opportunity = fixtures.approvedOpportunity(organisationA, "Park litter pick");
        MockHttpSession ownerSession = login(volunteerA.getEmail());
        MockHttpSession strangerSession = login(volunteerB.getEmail());

        mockMvc.perform(post("/api/favourites/opportunities/" + opportunity.getId())
                        .with(csrf()).session(ownerSession))
                .andExpect(status().isNoContent());
        assertThat(favouriteOpportunityRepository
                .existsByUserIdAndOpportunityId(volunteerA.getId(), opportunity.getId())).isTrue();

        // Deleting by the same opportunity id, but as a user who never favourited it, must
        // be a no-op on the owner's row rather than a lookup by opportunity id alone.
        mockMvc.perform(delete("/api/favourites/opportunities/" + opportunity.getId())
                        .with(csrf()).session(strangerSession))
                .andExpect(status().isNoContent());

        assertThat(favouriteOpportunityRepository
                .existsByUserIdAndOpportunityId(volunteerA.getId(), opportunity.getId()))
                .as("a stranger's delete call must not remove the owner's favourite")
                .isTrue();
    }

    // ------------------------------------------------------------------ opportunities

    @Test
    @DisplayName("An opportunity belonging to another organisation cannot be edited, submitted or given a new date")
    void opportunityIsScopedToItsOwningOrganisation() throws Exception {
        Opportunity opportunity = fixtures.approvedOpportunity(organisationA, "Riverside tree planting");
        MockHttpSession rivalOrgSession = login(adminB.getEmail());

        mockMvc.perform(put("/api/opportunities/" + opportunity.getId()).with(csrf())
                        .session(rivalOrgSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(new OpportunityUpdateRequest(validOpportunityDetailsRequest()))))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/opportunities/" + opportunity.getId() + "/submit")
                        .with(csrf()).session(rivalOrgSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/opportunities/" + opportunity.getId() + "/slots").with(csrf())
                        .session(rivalOrgSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json(new SlotCreateRequest(LocalDate.now().plusDays(30),
                                LocalTime.of(9, 0), LocalTime.of(15, 0), 5, null, true, null))))
                .andExpect(status().isForbidden());

        assertThat(opportunityRepository.findById(opportunity.getId()).orElseThrow().getTitle())
                .isEqualTo("Riverside tree planting");
        assertThat(slotRepository.findByOpportunityIdOrderBySlotDateAscStartTimeAsc(opportunity.getId()))
                .isEmpty();
    }

    // ------------------------------------------------------------------ fixture request bodies

    /** A structurally valid availability post request; only ownership is under test here. */
    private AvailabilityPostRequest validAvailabilityPostRequest() {
        UUID activityTypeId = fixtures.activityTypes().get(0).getId();
        return new AvailabilityPostRequest(
                AvailabilityPostType.INDIVIDUAL,       // postType
                null,                                  // companyName
                null,                                  // teamName
                1,                                     // volunteerCount
                "Manchester",                          // locationLabel
                "M1",                                  // postcodeArea
                null,                                  // latitude
                null,                                  // longitude
                25,                                    // travelRadiusKm
                LocalDate.now().plusDays(7),           // availableFrom
                LocalDate.now().plusDays(30),          // availableTo
                Set.of(1, 2),                          // weekdays
                null,                                  // earliestStartTime
                null,                                  // latestFinishTime
                null,                                  // transportNotes
                BudgetPreference.ANY,                  // budgetPreference
                EnvironmentPreference.ANY,             // environmentPreference
                PhysicalPreference.ANY,                // physicalPreference
                null,                                  // introduction
                ContactPreference.PLATFORM,            // contactPreference
                LocalDate.now().plusDays(60),          // expiresAt
                Set.of(activityTypeId),                // activityTypeIds
                null,                                  // causeTypeIds
                null);                                 // skills
    }

    /** A structurally valid saved search request; only ownership is under test here. */
    private SavedSearchRequest validSavedSearchRequest() {
        return new SavedSearchRequest(
                "Litter picking near me",              // name
                null,                                  // textQuery
                null,                                  // locationLabel
                null,                                  // latitude
                null,                                  // longitude
                null,                                  // radiusKm
                null,                                  // dateFrom
                null,                                  // dateTo
                null,                                  // timeOfDay
                null,                                  // groupSize
                null,                                  // costFilter
                null,                                  // environment
                null,                                  // physicalLevelCode
                null,                                  // corporateFriendly
                null,                                  // wheelchairAccessible
                null,                                  // dbsRequired
                null,                                  // remoteOnly
                null,                                  // minDurationMinutes
                null,                                  // maxDurationMinutes
                null,                                  // activityTypeIds
                null,                                  // causeTypeIds
                false);                                // alertsEnabled
    }

    /** A structurally valid opportunity details payload; only ownership is under test here. */
    private OpportunityDetailsRequest validOpportunityDetailsRequest() {
        UUID activityTypeId = fixtures.activityTypes().get(0).getId();
        UUID causeTypeId = fixtures.causeTypes().get(0).getId();
        return new OpportunityDetailsRequest(
                "Updated title",                       // title
                "Updated summary",                     // summary
                "Updated description",                 // description
                null,                                  // whatYouWillDo
                null,                                  // impactDescription
                Set.of(activityTypeId),                // activityTypeIds
                Set.of(causeTypeId),                   // causeTypeIds
                null,                                  // skills
                false,                                 // corporateFriendly
                ScheduleType.ONE_OFF,                  // scheduleType
                EnvironmentType.OUTDOOR,                // environment
                "MODERATE",                            // physicalLevelCode
                18,                                    // minimumAge
                false,                                 // under18WithAdult
                false,                                 // dbsRequired
                false,                                 // trainingRequired
                null,                                  // trainingDetails
                null,                                  // equipmentProvided
                null,                                  // whatToBring
                null,                                  // whatWeProvide
                null,                                  // refreshmentsInfo
                null,                                  // toiletsInfo
                null,                                  // accessibilityInfo
                false,                                 // wheelchairAccessible
                null,                                  // parkingInfo
                false,                                 // parkingAvailable
                null,                                  // publicTransportInfo
                false,                                 // publicTransportNearby
                false,                                 // weatherDependent
                null,                                  // expensesInfo
                false,                                 // expensesCovered
                CostType.FREE,                         // costType
                null,                                  // costAmount
                null,                                  // costDescription
                1,                                     // minGroupSize
                10,                                    // maxGroupSize
                0,                                     // minNoticeDays
                true,                                  // contactViaPlatform
                null,                                  // venueName
                null,                                  // addressLine1
                null,                                  // addressLine2
                "Manchester",                          // city
                null,                                  // postcode
                BigDecimal.valueOf(53.4808),           // latitude
                BigDecimal.valueOf(-2.2426),           // longitude
                false);                                // remote
    }
}
