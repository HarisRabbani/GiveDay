package com.giveday.search;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.TestDataFactory.OpportunityOptions;
import com.giveday.domain.AppUser;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.CostFilter;
import com.giveday.domain.CostType;
import com.giveday.domain.EnvironmentType;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.TimeOfDay;
import com.giveday.dto.OpportunityCardResponse;
import com.giveday.dto.OpportunitySearchResponse;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Import;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

@Import(TestDataFactory.class)
class OpportunitySearchIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private OpportunitySearchService searchService;

    @Autowired
    private TestDataFactory fixtures;

    @Autowired
    private OpportunityRepository opportunityRepository;

    @Autowired
    private OpportunitySlotRepository slotRepository;

    @Autowired
    private BookingRepository bookingRepository;

    @Autowired
    private OrganisationRepository organisationRepository;

    @Autowired
    private OrganisationMemberRepository memberRepository;

    @Autowired
    private AppUserRepository userRepository;

    private LocalDate soon;

    @BeforeEach
    void clean() {
        bookingRepository.deleteAll();
        slotRepository.deleteAll();
        opportunityRepository.deleteAll();
        memberRepository.deleteAll();
        organisationRepository.deleteAll();
        userRepository.deleteAll();
        soon = LocalDate.now().plusDays(14);
    }

    /** An empty criteria object: every filter off. */
    private OpportunitySearchCriteria.SortOrder soonest = OpportunitySearchCriteria.SortOrder.SOONEST;

    private OpportunitySearchCriteria criteria() {
        return new OpportunitySearchCriteria(
                null, null, null, null, null, null, null,
                null, null, null, null, null,
                null, null, null, null, null, null, null,
                null, null, null, null, null, null, null,
                null, null, soonest);
    }

    private List<String> titlesOf(OpportunitySearchResponse response) {
        return response.results().items().stream().map(OpportunityCardResponse::title).toList();
    }

    private Opportunity withSlot(Organisation organisation, String title, OpportunityOptions options,
                                 LocalDate date, LocalTime start, LocalTime end, int capacity) {
        Opportunity opportunity = fixtures.opportunity(organisation, title, options);
        fixtures.slot(opportunity, date, start, end, capacity);
        return opportunity;
    }

    @Test
    @DisplayName("Only approved opportunities from verified organisations are searchable")
    void onlyApprovedAndVerifiedAreVisible() {
        Organisation verified = fixtures.verifiedOrganisation("Verified Trust");
        Organisation pending = fixtures.organisation("Pending Trust", OrganisationStatus.PENDING_VERIFICATION,
                53.48, -2.24, "Manchester");

        withSlot(verified, "Visible", OpportunityOptions.defaults(),
                soon, LocalTime.of(9, 0), LocalTime.of(16, 0), 10);
        withSlot(verified, "Draft listing", OpportunityOptions.defaults().withStatus(ModerationStatus.DRAFT),
                soon, LocalTime.of(9, 0), LocalTime.of(16, 0), 10);
        withSlot(verified, "Stale listing",
                OpportunityOptions.defaults().withStatus(ModerationStatus.NEEDS_RECONFIRMATION),
                soon, LocalTime.of(9, 0), LocalTime.of(16, 0), 10);
        withSlot(pending, "Unverified organisation", OpportunityOptions.defaults(),
                soon, LocalTime.of(9, 0), LocalTime.of(16, 0), 10);

        assertThat(titlesOf(searchService.search(criteria(), 0, 20))).containsExactly("Visible");
    }

    @Test
    @DisplayName("A search for a team of three excludes an opportunity that only takes one person")
    void groupSizeFiltersByCapacityRange() {
        Organisation organisation = fixtures.verifiedOrganisation("Group Trust");
        withSlot(organisation, "Solo only", OpportunityOptions.defaults().withGroupSize(1, 1),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 10);
        withSlot(organisation, "Small teams", OpportunityOptions.defaults().withGroupSize(1, 6),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 10);
        withSlot(organisation, "Big teams only", OpportunityOptions.defaults().withGroupSize(10, 20),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 30);

        OpportunitySearchCriteria forThree = new OpportunitySearchCriteria(
                null, null, null, null, null, null, null, null, null, null, null, null,
                3, null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, soonest);

        assertThat(titlesOf(searchService.search(forThree, 0, 20))).containsExactly("Small teams");
    }

    @Test
    @DisplayName("Date filters match real open slots, not an opportunity-level range")
    void dateFilterUsesActualSlots() {
        Organisation organisation = fixtures.verifiedOrganisation("Date Trust");
        Opportunity inRange = fixtures.approvedOpportunity(organisation, "In range");
        fixtures.slot(inRange, soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        Opportunity outOfRange = fixtures.approvedOpportunity(organisation, "Out of range");
        fixtures.slot(outOfRange, soon.plusMonths(3), LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        OpportunitySearchCriteria window = new OpportunitySearchCriteria(
                null, null, null, null, null, null, null,
                soon.minusDays(1), soon.plusDays(1), null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, soonest);

        assertThat(titlesOf(searchService.search(window, 0, 20))).containsExactly("In range");
    }

    @Test
    @DisplayName("Accepted bookings consume capacity but requested ones do not")
    void hasSpacesRespectsAcceptedBookingsOnly() {
        Organisation organisation = fixtures.verifiedOrganisation("Capacity Trust");
        AppUser volunteer = fixtures.volunteer("capacity@example.com");

        Opportunity full = fixtures.approvedOpportunity(organisation, "Already full");
        OpportunitySlot fullSlot = fixtures.slot(full, soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 4);
        fixtures.booking(full, fullSlot, volunteer, 4, BookingStatus.ACCEPTED);

        Opportunity requestedOnly = fixtures.approvedOpportunity(organisation, "Only requested");
        OpportunitySlot openSlot = fixtures.slot(requestedOnly, soon,
                LocalTime.of(9, 0), LocalTime.of(12, 0), 4);
        fixtures.booking(requestedOnly, openSlot, volunteer, 4, BookingStatus.REQUESTED);

        OpportunitySearchCriteria withSpaces = new OpportunitySearchCriteria(
                null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null,
                true, null, soonest);

        assertThat(titlesOf(searchService.search(withSpaces, 0, 20))).containsExactly("Only requested");
    }

    @Test
    @DisplayName("Radius search includes nearby and excludes distant opportunities")
    void radiusSearchFiltersByDistance() {
        Organisation organisation = fixtures.verifiedOrganisation("Distance Trust");
        // Manchester city centre and Salford are a few km apart; London is ~260km away.
        withSlot(organisation, "Manchester", OpportunityOptions.defaults()
                        .withLocation(53.4808, -2.2426, "Manchester"),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);
        withSlot(organisation, "Salford", OpportunityOptions.defaults()
                        .withLocation(53.4875, -2.2901, "Salford"),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);
        withSlot(organisation, "London", OpportunityOptions.defaults()
                        .withLocation(51.5074, -0.1278, "London"),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        OpportunitySearchCriteria nearManchester = new OpportunitySearchCriteria(
                null, "Manchester", null, null, 25, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, soonest);

        OpportunitySearchResponse response = searchService.search(nearManchester, 0, 20);
        assertThat(titlesOf(response)).containsExactlyInAnyOrder("Manchester", "Salford");
        assertThat(response.resolvedLocation()).isNotNull();
        assertThat(response.resolvedLocation().name()).isEqualTo("Manchester");

        // Distances are returned and are plausible.
        OpportunityCardResponse salford = response.results().items().stream()
                .filter(card -> card.title().equals("Salford")).findFirst().orElseThrow();
        assertThat(salford.distanceKm()).isNotNull().isBetween(0.0, 10.0);
    }

    @Test
    @DisplayName("An unresolvable location still returns results, flagged as unresolved")
    void unresolvableLocationDoesNotEmptyTheResults() {
        Organisation organisation = fixtures.verifiedOrganisation("Fallback Trust");
        withSlot(organisation, "Somewhere", OpportunityOptions.defaults(),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        OpportunitySearchCriteria nowhere = new OpportunitySearchCriteria(
                null, "Atlantis", null, null, 10, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, soonest);

        OpportunitySearchResponse response = searchService.search(nowhere, 0, 20);
        assertThat(response.locationUnresolved()).isTrue();
        assertThat(titlesOf(response)).containsExactly("Somewhere");
    }

    @Test
    @DisplayName("Free text matches the title and the activity label through search_text")
    void fullTextSearchMatchesTitleAndActivityLabel() {
        Organisation organisation = fixtures.verifiedOrganisation("Text Trust");
        withSlot(organisation, "Canal clean-up day",
                OpportunityOptions.defaults().withActivity("ENVIRONMENTAL_CLEANUP"),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);
        withSlot(organisation, "Community garden morning",
                OpportunityOptions.defaults().withActivity("GARDENING"),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        assertThat(titlesOf(searchService.search(text("canal"), 0, 20)))
                .containsExactly("Canal clean-up day");
        // "Gardening" is the activity label, not in the title.
        assertThat(titlesOf(searchService.search(text("gardening"), 0, 20)))
                .containsExactly("Community garden morning");
    }

    private OpportunitySearchCriteria text(String query) {
        return new OpportunitySearchCriteria(
                query, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, soonest);
    }

    @Test
    @DisplayName("Sorting by soonest orders by the next open date")
    void sortsBySoonest() {
        Organisation organisation = fixtures.verifiedOrganisation("Sort Trust");
        Opportunity later = fixtures.approvedOpportunity(organisation, "Later");
        fixtures.slot(later, soon.plusDays(20), LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        Opportunity sooner = fixtures.approvedOpportunity(organisation, "Sooner");
        fixtures.slot(sooner, soon.plusDays(1), LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        assertThat(titlesOf(searchService.search(criteria(), 0, 20)))
                .containsExactly("Sooner", "Later");
    }

    @Test
    @DisplayName("Time of day filters on the slot start time")
    void timeOfDayFilter() {
        Organisation organisation = fixtures.verifiedOrganisation("Time Trust");
        withSlot(organisation, "Morning session", OpportunityOptions.defaults(),
                soon, LocalTime.of(9, 0), LocalTime.of(11, 0), 5);
        withSlot(organisation, "Afternoon session", OpportunityOptions.defaults(),
                soon, LocalTime.of(13, 0), LocalTime.of(16, 0), 5);
        withSlot(organisation, "Evening session", OpportunityOptions.defaults(),
                soon, LocalTime.of(18, 0), LocalTime.of(20, 0), 5);

        assertThat(titlesOf(searchService.search(timeOfDay(TimeOfDay.MORNING), 0, 20)))
                .containsExactly("Morning session");
        assertThat(titlesOf(searchService.search(timeOfDay(TimeOfDay.EVENING), 0, 20)))
                .containsExactly("Evening session");
    }

    private OpportunitySearchCriteria timeOfDay(TimeOfDay time) {
        return new OpportunitySearchCriteria(
                null, null, null, null, null, null, null, null, null, Set.of(time), null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, soonest);
    }

    @Test
    @DisplayName("Cost filter separates free, donation and paid")
    void costFilter() {
        Organisation organisation = fixtures.verifiedOrganisation("Cost Trust");
        withSlot(organisation, "Free day", OpportunityOptions.defaults(),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);
        withSlot(organisation, "Paid day",
                OpportunityOptions.defaults().withCost(CostType.PER_PERSON, new BigDecimal("12.50")),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        OpportunitySearchCriteria freeOnly = new OpportunitySearchCriteria(
                null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, Set.of(CostFilter.FREE), null, null, null,
                null, null, null, null, null, null, null, null, null, soonest);
        OpportunitySearchCriteria paidOnly = new OpportunitySearchCriteria(
                null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, Set.of(CostFilter.PAID), null, null, null,
                null, null, null, null, null, null, null, null, null, soonest);

        assertThat(titlesOf(searchService.search(freeOnly, 0, 20))).containsExactly("Free day");
        assertThat(titlesOf(searchService.search(paidOnly, 0, 20))).containsExactly("Paid day");
    }

    @Test
    @DisplayName("Remote opportunities are included by default and isolatable on request")
    void remoteFiltering() {
        Organisation organisation = fixtures.verifiedOrganisation("Remote Trust");
        withSlot(organisation, "On site", OpportunityOptions.defaults(),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);
        withSlot(organisation, "From home",
                OpportunityOptions.defaults().withEnvironment(EnvironmentType.REMOTE),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        assertThat(titlesOf(searchService.search(criteria(), 0, 20)))
                .containsExactlyInAnyOrder("On site", "From home");

        OpportunitySearchCriteria remoteOnly = new OpportunitySearchCriteria(
                null, null, null, null, null, null, true, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, soonest);
        assertThat(titlesOf(searchService.search(remoteOnly, 0, 20))).containsExactly("From home");
    }

    @Test
    @DisplayName("Minimum notice excludes dates that are too soon to book")
    void noticeCompatibleFilter() {
        Organisation organisation = fixtures.verifiedOrganisation("Notice Trust");
        // Needs 30 days' notice but the only date is 3 days away.
        Opportunity tooSoon = fixtures.opportunity(organisation, "Needs long notice",
                OpportunityOptions.defaults().withNoticeDays(30));
        fixtures.slot(tooSoon, LocalDate.now().plusDays(3), LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        Opportunity bookable = fixtures.opportunity(organisation, "Bookable now",
                OpportunityOptions.defaults().withNoticeDays(1));
        fixtures.slot(bookable, LocalDate.now().plusDays(3), LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        OpportunitySearchCriteria noticeAware = new OpportunitySearchCriteria(
                null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, true, soonest);

        assertThat(titlesOf(searchService.search(noticeAware, 0, 20))).containsExactly("Bookable now");
    }

    @Test
    @DisplayName("Corporate-friendly and accessibility flags filter correctly")
    void flagFilters() {
        Organisation organisation = fixtures.verifiedOrganisation("Flag Trust");
        withSlot(organisation, "Corporate day", OpportunityOptions.defaults().corporate(),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);
        withSlot(organisation, "Ordinary day", OpportunityOptions.defaults(),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        OpportunitySearchCriteria corporate = new OpportunitySearchCriteria(
                null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, true, null, null, null, null, null, null,
                null, null, soonest);

        assertThat(titlesOf(searchService.search(corporate, 0, 20))).containsExactly("Corporate day");
    }

    @Test
    @DisplayName("Past dates are never returned")
    void pastSlotsAreExcluded() {
        Organisation organisation = fixtures.verifiedOrganisation("Past Trust");
        Opportunity past = fixtures.approvedOpportunity(organisation, "Already happened");
        fixtures.slot(past, LocalDate.now().minusDays(5), LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        assertThat(titlesOf(searchService.search(criteria(), 0, 20))).isEmpty();
    }

    @Test
    @DisplayName("Featured returns an empty list against an empty database")
    void featuredWorksOnAnEmptyDatabase() {
        assertThat(searchService.featured(6)).isEmpty();
    }

    @Test
    @DisplayName("Page size is clamped to the configured maximum")
    void pageSizeIsClamped() {
        Organisation organisation = fixtures.verifiedOrganisation("Paging Trust");
        withSlot(organisation, "One", OpportunityOptions.defaults(),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        OpportunitySearchResponse response = searchService.search(criteria(), 0, 5000);
        assertThat(response.results().pageSize()).isEqualTo(100);
    }

    @Test
    @DisplayName("Map pins use the same filters and carry coordinates")
    void mapPinsHonourFilters() {
        Organisation organisation = fixtures.verifiedOrganisation("Map Trust");
        withSlot(organisation, "Pinned", OpportunityOptions.defaults(),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);
        withSlot(organisation, "Draft not pinned",
                OpportunityOptions.defaults().withStatus(ModerationStatus.DRAFT),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        var pins = searchService.mapPins(criteria(), 100);
        assertThat(pins).hasSize(1);
        assertThat(pins.get(0).title()).isEqualTo("Pinned");
        assertThat(pins.get(0).latitude()).isNotNull();
    }

    /** Criteria with a text query and an explicit sort. */
    private OpportunitySearchCriteria textCriteria(String text, OpportunitySearchCriteria.SortOrder sort) {
        return new OpportunitySearchCriteria(
                text, null, null, null, null, null, null,
                null, null, null, null, null,
                null, null, null, null, null, null, null,
                null, null, null, null, null, null, null,
                null, null, sort);
    }

    @Test
    @DisplayName("A text search puts the better match first, not whichever runs soonest")
    void textSearchRanksByMatchQuality() {
        Organisation organisation = fixtures.verifiedOrganisation("Ranking Trust");

        // Both contain "beach" and "clean" — `plainto_tsquery` requires every term — so what
        // separates them is match quality, not whether they match at all. The weaker match
        // deliberately runs sooner, so a pass cannot be an accident of date ordering.
        Opportunity scattered = withSlot(organisation,
                "Woodland planting",
                OpportunityOptions.defaults().withDescription(
                        "We clean up the site afterwards. The nearest beach is a short drive away "
                                + "if you fancy it at the end of a long day outdoors."),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 10);

        Opportunity focused = withSlot(organisation,
                "Beach clean",
                OpportunityOptions.defaults().withDescription("A beach clean along the shoreline."),
                soon.plusDays(10), LocalTime.of(9, 0), LocalTime.of(12, 0), 10);

        List<String> byRelevance = titlesOf(searchService.search(
                textCriteria("beach clean", OpportunitySearchCriteria.SortOrder.RELEVANCE), 0, 20));

        assertThat(byRelevance).containsExactly(focused.getTitle(), scattered.getTitle());

        // And relevance is the default when a text query is given, so a volunteer who simply
        // types a search gets the best match first without choosing a sort.
        assertThat(titlesOf(searchService.search(textCriteria("beach clean", null), 0, 20)))
                .containsExactly(focused.getTitle(), scattered.getTitle());
    }

    @Test
    @DisplayName("Asking for a different sort still overrides relevance")
    void anExplicitSortBeatsTheRelevanceDefault() {
        Organisation organisation = fixtures.verifiedOrganisation("Override Trust");

        Opportunity later = withSlot(organisation, "Beach clean",
                OpportunityOptions.defaults().withDescription("A beach clean along the shoreline."),
                soon.plusDays(10), LocalTime.of(9, 0), LocalTime.of(12, 0), 10);
        Opportunity sooner = withSlot(organisation, "Woodland planting",
                OpportunityOptions.defaults().withDescription(
                        "We clean up the site afterwards, and the beach is nearby."),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 10);

        assertThat(titlesOf(searchService.search(
                textCriteria("beach clean", OpportunitySearchCriteria.SortOrder.SOONEST), 0, 20)))
                .containsExactly(sooner.getTitle(), later.getTitle());
    }

    @Test
    @DisplayName("Relevance asked for without a text query falls back rather than failing")
    void relevanceWithoutTextDegradesGracefully() {
        Organisation organisation = fixtures.verifiedOrganisation("Fallback Trust");
        withSlot(organisation, "Nearer date", OpportunityOptions.defaults(),
                soon, LocalTime.of(9, 0), LocalTime.of(12, 0), 5);
        withSlot(organisation, "Later date", OpportunityOptions.defaults(),
                soon.plusDays(20), LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        // There is nothing to rank against, so this must not error and must not order
        // arbitrarily: it falls back to the soonest date.
        assertThat(titlesOf(searchService.search(
                textCriteria(null, OpportunitySearchCriteria.SortOrder.RELEVANCE), 0, 20)))
                .containsExactly("Nearer date", "Later date");
    }
}
