package com.giveday.service;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.config.GiveDayProperties;
import com.giveday.domain.AppUser;
import com.giveday.domain.Notification;
import com.giveday.domain.Organisation;
import com.giveday.dto.SavedSearchRequest;
import com.giveday.dto.SavedSearchResponse;
import com.giveday.repository.NotificationRepository;
import com.giveday.repository.SavedSearchMatchRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageRequest;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Saved-search alerts.
 *
 * <p>The part that rots silently is not "did an email go out" but the bookkeeping around it:
 * a volunteer who is told about the same opportunity every morning unsubscribes, and one
 * emailed forty matches at once does too. So the tests below are mostly about the second
 * run, the cap, and the off switch.
 */
@Import(TestDataFactory.class)
class SavedSearchAlertIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private SavedSearchAlertScheduler scheduler;
    @Autowired
    private SavedSearchService savedSearchService;
    @Autowired
    private TestDataFactory fixtures;
    @Autowired
    private SavedSearchMatchRepository matchRepository;
    @Autowired
    private NotificationRepository notificationRepository;
    @Autowired
    private GiveDayProperties properties;

    private String unique(String prefix) {
        return prefix + "-" + UUID.randomUUID() + "@example.com";
    }

    /**
     * A saved search scoped to one distinctive word.
     *
     * <p>The Spring context — and so the database — is shared across this class and there is
     * no rollback, so a search matching everything would also pick up whatever earlier tests
     * left behind. Each test coins its own token and only publishes opportunities carrying
     * it, which keeps the counts below meaningful.
     */
    private SavedSearchResponse savedSearch(AppUser user, String token, boolean alertsEnabled) {
        return savedSearchService.create(user.getId(), new SavedSearchRequest(
                "Anything " + token, token, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, alertsEnabled));
    }

    /** A token no other test uses, safe for full-text matching. */
    private String token(String prefix) {
        return prefix + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
    }

    private void publishOpportunities(Organisation organisation, String token, int count) {
        for (int i = 0; i < count; i++) {
            var opportunity = fixtures.approvedOpportunity(organisation, token + " listing " + i);
            fixtures.slot(opportunity, LocalDate.now().plusDays(14 + i),
                    LocalTime.of(9, 0), LocalTime.of(12, 0), 5);
        }
    }

    private List<Notification> notificationsFor(AppUser user) {
        return notificationRepository
                .findByUserIdOrderByCreatedAtDesc(user.getId(), PageRequest.of(0, 50))
                .getContent();
    }

    @Test
    @DisplayName("A new match is alerted once, and never alerted again")
    void aMatchIsNotifiedOnceAndOnlyOnce() {
        AppUser volunteer = fixtures.volunteer(unique("alert-once"));
        Organisation organisation = fixtures.verifiedOrganisation("Alert Once Trust");
        String token = token("freshly");
        publishOpportunities(organisation, token, 1);

        SavedSearchResponse search = savedSearch(volunteer, token, true);

        assertThat(scheduler.processOne(search.id())).isTrue();
        long afterFirst = notificationsFor(volunteer).size();
        assertThat(afterFirst).isPositive();
        assertThat(matchRepository.findNotifiedOpportunityIds(search.id())).hasSize(1);

        // Nothing has changed since, so the second run must find nothing new. Without the
        // `saved_search_match` bookkeeping this would alert the same opportunity daily.
        assertThat(scheduler.processOne(search.id())).isFalse();
        assertThat(notificationsFor(volunteer)).hasSize((int) afterFirst);
        assertThat(matchRepository.findNotifiedOpportunityIds(search.id())).hasSize(1);
    }

    @Test
    @DisplayName("Only opportunities published since the last alert are reported")
    void onlyGenuinelyNewMatchesAreReported() {
        AppUser volunteer = fixtures.volunteer(unique("alert-new"));
        Organisation organisation = fixtures.verifiedOrganisation("Alert New Trust");
        String token = token("batched");
        publishOpportunities(organisation, token, 1);

        SavedSearchResponse search = savedSearch(volunteer, token, true);
        assertThat(scheduler.processOne(search.id())).isTrue();

        // One more appears.
        publishOpportunities(organisation, token, 1);
        assertThat(scheduler.processOne(search.id())).isTrue();

        // Two alerted in total — the new one, not the old one over again.
        assertThat(matchRepository.findNotifiedOpportunityIds(search.id())).hasSize(2);
    }

    @Test
    @DisplayName("One run never reports more opportunities than the configured cap")
    void thePerRunCapIsHonoured() {
        int cap = properties.savedSearch().maxOpportunitiesPerAlert();

        AppUser volunteer = fixtures.volunteer(unique("alert-cap"));
        Organisation organisation = fixtures.verifiedOrganisation("Alert Cap Trust");
        String token = token("bulky");
        publishOpportunities(organisation, token, cap + 3);

        SavedSearchResponse search = savedSearch(volunteer, token, true);
        assertThat(scheduler.processOne(search.id())).isTrue();

        // The cap exists so a volunteer is not sent an unreadable wall of results.
        assertThat(matchRepository.findNotifiedOpportunityIds(search.id())).hasSize(cap);

        // The remainder is not lost — the next run picks it up.
        assertThat(scheduler.processOne(search.id())).isTrue();
        assertThat(matchRepository.findNotifiedOpportunityIds(search.id())).hasSize(cap + 3);
    }

    @Test
    @DisplayName("A saved search with alerts switched off is left alone")
    void alertsOffMeansNothingIsSent() {
        AppUser volunteer = fixtures.volunteer(unique("alert-off"));
        Organisation organisation = fixtures.verifiedOrganisation("Alert Off Trust");
        String token = token("unwanted");
        publishOpportunities(organisation, token, 2);

        SavedSearchResponse search = savedSearch(volunteer, token, false);

        assertThat(scheduler.processOne(search.id())).isFalse();
        assertThat(matchRepository.findNotifiedOpportunityIds(search.id())).isEmpty();
        assertThat(notificationsFor(volunteer)).isEmpty();
    }

    @Test
    @DisplayName("A saved search that matches nothing produces no alert at all")
    void noMatchesMeansNoAlert() {
        AppUser volunteer = fixtures.volunteer(unique("alert-empty"));
        SavedSearchResponse search = savedSearch(volunteer, token("nothingatall"), true);

        // An alert saying "nothing matched" is noise, so silence is the correct behaviour.
        assertThat(scheduler.processOne(search.id())).isFalse();
        assertThat(notificationsFor(volunteer)).isEmpty();
    }
}
