package com.giveday.seed;

import com.giveday.config.GiveDayProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.List;

/**
 * Decides whether demo data may be created, and refuses loudly when it may not.
 *
 * <p>Demo data is disabled by default. If it is requested while a production profile is
 * active, startup fails unless an operator has additionally set
 * {@code ALLOW_DUMMY_DATA_IN_PRODUCTION=true}. Failing startup is deliberate: silently
 * ignoring the request would leave an operator believing seeding had happened, and
 * silently proceeding would write fake organisations into a real database.
 */
@Component
public class DemoDataGuard {

    private static final Logger log = LoggerFactory.getLogger(DemoDataGuard.class);

    /** Profiles treated as production for this check. */
    private static final List<String> PRODUCTION_PROFILES = List.of("prod", "production");

    private final GiveDayProperties properties;
    private final Environment environment;

    public DemoDataGuard(GiveDayProperties properties, Environment environment) {
        this.properties = properties;
        this.environment = environment;
    }

    /**
     * @return true when the seed service should run.
     * @throws IllegalStateException when demo data was requested in production without
     *         the explicit override.
     */
    public boolean shouldSeed() {
        if (!properties.demoData().enabled()) {
            return false;
        }
        if (isProductionProfileActive() && !properties.demoData().allowInProduction()) {
            throw new IllegalStateException("""
                    Demo data was requested but a production profile is active.
                    Refusing to write demo data into a production database.
                    If this really is intended, set ALLOW_DUMMY_DATA_IN_PRODUCTION=true.""");
        }
        warnLoudly();
        return true;
    }

    boolean isProductionProfileActive() {
        return Arrays.stream(environment.getActiveProfiles())
                .map(profile -> profile.toLowerCase(java.util.Locale.ROOT))
                .anyMatch(PRODUCTION_PROFILES::contains);
    }

    private void warnLoudly() {
        log.warn("***************************************************************");
        log.warn("*  DEMO DATA MODE IS ENABLED                                  *");
        log.warn("*                                                             *");
        log.warn("*  This database will be populated with fictional             *");
        log.warn("*  organisations, users and bookings, and with demo accounts  *");
        log.warn("*  whose passwords are published in the README.               *");
        log.warn("*                                                             *");
        log.warn("*  NEVER enable this on a production deployment.              *");
        log.warn("***************************************************************");
        if (properties.demoData().allowInProduction()) {
            log.warn("ALLOW_DUMMY_DATA_IN_PRODUCTION is set. The production safety check is disabled.");
        }
    }
}
