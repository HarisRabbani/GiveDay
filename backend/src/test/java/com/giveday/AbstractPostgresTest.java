package com.giveday;

import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.UUID;

/**
 * Base class for integration tests.
 *
 * <p>Every integration test runs against a real PostgreSQL instance, because that is the
 * production database and the schema relies on PostgreSQL features (partial indexes, GIN
 * full-text indexes, {@code timestamptz}, row locking) that an in-memory database would
 * not reproduce faithfully. H2 is never used.
 *
 * <p>Two ways of obtaining that instance are supported:
 *
 * <ul>
 *   <li><b>Testcontainers (default).</b> A {@code postgres:16-alpine} container is started
 *       once per JVM. This is what CI and a clean checkout use.</li>
 *   <li><b>An already-running server.</b> If {@code GIVEDAY_TEST_DB_URL} is set (as an
 *       environment variable or a system property), that server is used instead and a
 *       uniquely named database is created on it for this JVM, then dropped afterwards.
 *       This exists because Docker-in-Windows environments sometimes cannot expose a
 *       daemon endpoint that Testcontainers can discover, and a developer should not be
 *       blocked from running the suite by that. The database is still real PostgreSQL,
 *       and each run still starts from an empty schema that Flyway builds from scratch.</li>
 * </ul>
 *
 * <p>Either way Flyway builds the schema and Hibernate validates the mapping against it,
 * so a mismatch between the migrations and the entities fails the build.
 */
@SpringBootTest
@ActiveProfiles("test")
public abstract class AbstractPostgresTest {

    /**
     * JDBC URL of a running PostgreSQL server to use instead of Testcontainers. It should
     * point at an administrative database (typically {@code postgres}); a throwaway
     * database is created on the same server for the test run.
     */
    private static final String EXTERNAL_URL_KEY = "GIVEDAY_TEST_DB_URL";
    private static final String EXTERNAL_USER_KEY = "GIVEDAY_TEST_DB_USERNAME";
    private static final String EXTERNAL_PASSWORD_KEY = "GIVEDAY_TEST_DB_PASSWORD";

    private static final String jdbcUrl;
    private static final String username;
    private static final String password;

    static {
        String externalUrl = setting(EXTERNAL_URL_KEY);
        if (externalUrl != null && !externalUrl.isBlank()) {
            username = orDefault(setting(EXTERNAL_USER_KEY), "giveday");
            password = orDefault(setting(EXTERNAL_PASSWORD_KEY), "giveday");
            jdbcUrl = createThrowawayDatabase(externalUrl, username, password);
        } else {
            PostgreSQLContainer<?> container = new PostgreSQLContainer<>("postgres:16-alpine")
                    .withDatabaseName("giveday_test")
                    .withUsername("giveday")
                    .withPassword("giveday");
            container.start();
            jdbcUrl = container.getJdbcUrl();
            username = container.getUsername();
            password = container.getPassword();
        }
    }

    @DynamicPropertySource
    static void datasourceProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> jdbcUrl);
        registry.add("spring.datasource.username", () -> username);
        registry.add("spring.datasource.password", () -> password);
    }

    /**
     * Creates an empty database on the given server for this JVM and returns its URL.
     * Mirrors what Testcontainers gives us: a clean database that Flyway migrates from
     * nothing. It is dropped on shutdown so repeated runs do not accumulate databases.
     */
    private static String createThrowawayDatabase(String adminUrl, String user, String pass) {
        String databaseName = "giveday_test_" + UUID.randomUUID().toString().replace("-", "");
        try (Connection connection = DriverManager.getConnection(adminUrl, user, pass);
             Statement statement = connection.createStatement()) {
            // The name is generated here, never supplied by a caller, so quoting it is
            // sufficient; CREATE DATABASE cannot take a bind parameter.
            statement.execute("CREATE DATABASE \"" + databaseName + "\"");
        } catch (Exception e) {
            throw new IllegalStateException(
                    "Unable to create a test database on " + adminUrl + ". "
                            + "Unset " + EXTERNAL_URL_KEY + " to use Testcontainers instead.", e);
        }

        Runtime.getRuntime().addShutdownHook(new Thread(() -> dropDatabase(adminUrl, user, pass, databaseName)));
        return replaceDatabase(adminUrl, databaseName);
    }

    private static void dropDatabase(String adminUrl, String user, String pass, String databaseName) {
        try (Connection connection = DriverManager.getConnection(adminUrl, user, pass);
             Statement statement = connection.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS \"" + databaseName + "\" WITH (FORCE)");
        } catch (Exception e) {
            // A leftover test database is untidy but harmless; never fail a run over it.
            System.err.println("Could not drop test database " + databaseName + ": " + e.getMessage());
        }
    }

    /** Swaps the database segment of a {@code jdbc:postgresql://host:port/db} URL. */
    private static String replaceDatabase(String adminUrl, String databaseName) {
        int lastSlash = adminUrl.lastIndexOf('/');
        int queryStart = adminUrl.indexOf('?', lastSlash);
        String query = queryStart >= 0 ? adminUrl.substring(queryStart) : "";
        return adminUrl.substring(0, lastSlash + 1) + databaseName + query;
    }

    /** System property wins over environment variable, so a single run can override. */
    private static String setting(String key) {
        String fromProperty = System.getProperty(key.toLowerCase(java.util.Locale.ROOT).replace('_', '.'));
        if (fromProperty != null && !fromProperty.isBlank()) {
            return fromProperty;
        }
        return System.getenv(key);
    }

    private static String orDefault(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }
}
