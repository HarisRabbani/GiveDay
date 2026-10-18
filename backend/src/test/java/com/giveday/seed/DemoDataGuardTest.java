package com.giveday.seed;

import com.giveday.config.GiveDayProperties;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import java.time.Duration;
import java.time.Period;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * The production safety check around demo data.
 *
 * <p>Refusing loudly matters: silently skipping would leave an operator believing the seed
 * ran, and silently proceeding would write fictional organisations into a real database.
 */
class DemoDataGuardTest {

    private GiveDayProperties propertiesWith(boolean enabled, boolean allowInProduction) {
        return new GiveDayProperties(
                "http://localhost:8080",
                new GiveDayProperties.DemoData(enabled, allowInProduction, "demo-data-v1", "1", 1L),
                new GiveDayProperties.BootstrapAdmin(null, null),
                new GiveDayProperties.Storage("./target/test-uploads", 8388608L, 10, 2000, 480),
                new GiveDayProperties.Security("", 4, "", GiveDayProperties.Security.DEFAULT_CSP),
                new GiveDayProperties.RateLimit(false, 10, 5, 5, 20, 10),
                new GiveDayProperties.Tokens(Duration.ofHours(48), Duration.ofHours(2)),
                new GiveDayProperties.Freshness(Period.ofDays(90), Period.ofDays(14), "0 15 2 * * *"),
                new GiveDayProperties.SavedSearch("0 0 7 * * *", 10),
                new GiveDayProperties.Reminders("0 30 6 * * *", List.of(7, 1)),
                new GiveDayProperties.Invitations(21, "0 20 2 * * *"),
                new GiveDayProperties.Search(20, 100, 25),
                new GiveDayProperties.Email(false, "no-reply@giveday.local", "GiveDay"),
                new GiveDayProperties.Availability("0 10 2 * * *"),
                new GiveDayProperties.Waitlist(48, "0 5 * * * *"));
    }

    private DemoDataGuard guard(boolean enabled, boolean allowInProduction, String... activeProfiles) {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles(activeProfiles);
        return new DemoDataGuard(propertiesWith(enabled, allowInProduction), environment);
    }

    @Test
    @DisplayName("Demo data is off by default")
    void disabledByDefault() {
        assertThat(guard(false, false).shouldSeed()).isFalse();
        assertThat(guard(false, false, "prod").shouldSeed()).isFalse();
    }

    @Test
    @DisplayName("Demo data runs in a non-production profile when enabled")
    void enabledOutsideProduction() {
        assertThat(guard(true, false).shouldSeed()).isTrue();
        assertThat(guard(true, false, "dev").shouldSeed()).isTrue();
    }

    @Test
    @DisplayName("Demo data in production fails startup rather than seeding or silently skipping")
    void refusesInProduction() {
        assertThatThrownBy(() -> guard(true, false, "prod").shouldSeed())
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("ALLOW_DUMMY_DATA_IN_PRODUCTION");

        assertThatThrownBy(() -> guard(true, false, "production").shouldSeed())
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("The explicit override permits production seeding, and nothing else does")
    void overrideAllowsProduction() {
        assertThat(guard(true, true, "prod").shouldSeed()).isTrue();
        // The override alone must not turn demo data on.
        assertThat(guard(false, true, "prod").shouldSeed()).isFalse();
    }
}
