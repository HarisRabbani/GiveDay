package com.giveday.seed;

import com.giveday.config.GiveDayProperties;
import com.giveday.repository.AppSeedRunRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * Runs demo data creation at startup, once Flyway has built the schema and Hibernate has
 * validated it.
 *
 * <p>Ordered after the bootstrap administrator so that, in a demo database, the demo admin
 * and any configured bootstrap admin do not race.
 */
@Component
@Order(20)
public class DemoDataSeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoDataSeeder.class);

    private final DemoDataGuard guard;
    private final DemoDataGenerator generator;
    private final AppSeedRunRepository seedRunRepository;
    private final GiveDayProperties properties;

    public DemoDataSeeder(DemoDataGuard guard,
                          DemoDataGenerator generator,
                          AppSeedRunRepository seedRunRepository,
                          GiveDayProperties properties) {
        this.guard = guard;
        this.generator = generator;
        this.seedRunRepository = seedRunRepository;
        this.properties = properties;
    }

    @Override
    public void run(ApplicationArguments args) {
        // Throws if demo data was requested under a production profile without the
        // explicit override, which fails startup rather than seeding or silently skipping.
        if (!guard.shouldSeed()) {
            return;
        }

        String seedId = properties.demoData().seedId();
        String seedVersion = properties.demoData().seedVersion();

        // The marker records both the seed's identity and its version, so a re-run can tell
        // "this exact dataset is already here" from "a different version of it is".
        var applied = seedRunRepository.findBySeedId(seedId);
        if (applied.isPresent()) {
            String appliedVersion = applied.get().getSeedVersion();
            if (seedVersion.equals(appliedVersion)) {
                log.info("Demo data seed '{}' version {} has already been applied; nothing to do.",
                        seedId, seedVersion);
            } else {
                // Deliberately not re-seeded. The generator adds records rather than
                // replacing them, so running a second version over the first would duplicate
                // every organisation, opportunity and booking. Saying so is more useful than
                // either silently skipping or silently doubling the dataset.
                log.warn("Demo data seed '{}' version {} is already applied, but version {} was "
                                + "requested. Refusing to seed over an existing dataset, which "
                                + "would duplicate it. Start from an empty database to apply the "
                                + "newer version.",
                        seedId, appliedVersion, seedVersion);
            }
            return;
        }

        generator.generate();
    }
}
