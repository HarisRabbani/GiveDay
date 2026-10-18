package com.giveday;

import jakarta.persistence.EntityManager;
import jakarta.persistence.metamodel.EntityType;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Proves the Flyway migrations and the JPA mapping agree.
 *
 * <p>The test profile runs Flyway against an empty PostgreSQL container and then starts
 * Hibernate with {@code ddl-auto=validate}. If any entity declares a column, type or
 * constraint the migrated schema does not have, the context fails to start and this test
 * fails. It is the guard that keeps the migrations and the entities from drifting apart.
 */
class SchemaValidationTest extends AbstractPostgresTest {

    @Autowired
    private EntityManager entityManager;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    @DisplayName("Flyway builds the schema and Hibernate validates every entity against it")
    void schemaMatchesEntities() {
        Set<EntityType<?>> entities = entityManager.getMetamodel().getEntities();
        // Reaching this point already means validation passed; assert the mapping is
        // actually populated so the test cannot silently pass against an empty metamodel.
        assertThat(entities).hasSizeGreaterThanOrEqualTo(35);
    }

    @Test
    @DisplayName("All migrations applied successfully")
    void migrationsApplied() {
        Integer failed = jdbcTemplate.queryForObject(
                "select count(*) from flyway_schema_history where success = false", Integer.class);
        assertThat(failed).isZero();

        Integer applied = jdbcTemplate.queryForObject(
                "select count(*) from flyway_schema_history where success = true", Integer.class);
        assertThat(applied).isGreaterThanOrEqualTo(3);
    }

    @Test
    @DisplayName("Reference data is present")
    void referenceDataLoaded() {
        assertThat(count("activity_type")).isEqualTo(19);
        assertThat(count("cause_type")).isEqualTo(15);
        assertThat(count("physical_level")).isEqualTo(3);
        assertThat(count("report_reason")).isEqualTo(8);
    }

    @Test
    @DisplayName("Search indexes exist")
    void searchIndexesCreated() {
        Integer fullText = jdbcTemplate.queryForObject(
                "select count(*) from pg_indexes where indexname = 'ix_opportunity_search_text'",
                Integer.class);
        assertThat(fullText).isEqualTo(1);
    }

    private Integer count(String table) {
        return jdbcTemplate.queryForObject("select count(*) from " + table, Integer.class);
    }
}
