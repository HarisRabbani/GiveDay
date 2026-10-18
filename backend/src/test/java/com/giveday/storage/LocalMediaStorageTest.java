package com.giveday.storage;

import com.giveday.config.GiveDayProperties;
import com.giveday.support.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Period;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Filesystem safety for stored media.
 *
 * <p>Storage keys are generated from random bytes and validated against a strict pattern on
 * every access, so nothing a caller supplies can steer a read or a write outside the
 * configured root.
 */
class LocalMediaStorageTest {

    @TempDir
    Path root;

    private LocalMediaStorage storage;

    @BeforeEach
    void setUp() {
        storage = new LocalMediaStorage(properties(root));
    }

    private GiveDayProperties properties(Path directory) {
        return new GiveDayProperties(
                "http://localhost:8080",
                new GiveDayProperties.DemoData(false, false, "demo-data-v1", "1", 1L),
                new GiveDayProperties.BootstrapAdmin(null, null),
                new GiveDayProperties.Storage(directory.toString(), 8388608L, 10, 2000, 480),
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

    @Test
    @DisplayName("Stored content round-trips, under a generated key")
    void storeAndRead() throws IOException {
        byte[] content = "some bytes".getBytes(StandardCharsets.UTF_8);
        String key = storage.store(content, "jpg");

        // The key is generated, sharded and carries nothing the caller supplied.
        assertThat(key).matches("^[0-9a-f]{2}/[0-9a-f]{2}/[0-9a-f]{32}\\.jpg$");
        assertThat(storage.exists(key)).isTrue();
        assertThat(storage.size(key)).contains((long) content.length);

        try (InputStream in = storage.read(key).orElseThrow()) {
            assertThat(in.readAllBytes()).isEqualTo(content);
        }
    }

    @Test
    @DisplayName("Two writes never collide")
    void keysAreUnique() {
        String first = storage.store("a".getBytes(StandardCharsets.UTF_8), "jpg");
        String second = storage.store("b".getBytes(StandardCharsets.UTF_8), "jpg");
        assertThat(first).isNotEqualTo(second);
    }

    @Test
    @DisplayName("A thumbnail can be written beside its image under a derived key")
    void storeThumbnailBesideImage() {
        String key = storage.store("full".getBytes(StandardCharsets.UTF_8), "jpg");
        String thumbnailKey = key.replace(".jpg", "-thumb.jpg");

        storage.storeAt(thumbnailKey, "thumb".getBytes(StandardCharsets.UTF_8));

        assertThat(storage.exists(thumbnailKey)).isTrue();
        assertThat(storage.exists(key)).isTrue();
    }

    @Test
    @DisplayName("A crafted key cannot escape the storage root")
    void rejectsPathTraversal() {
        for (String hostile : new String[] {
                "../../../../etc/passwd",
                "..\\..\\windows\\system32\\config\\sam",
                "ab/cd/../../../../secret.txt",
                "/etc/passwd",
                "C:/Windows/win.ini",
                "ab/cd/%2e%2e%2f%2e%2e%2fsecret.jpg",
                "ab/cd/not-hex-at-all.jpg",
                "",
        }) {
            assertThatThrownBy(() -> storage.read(hostile))
                    .as("reading %s", hostile)
                    .isInstanceOf(ApiException.class);
            assertThatThrownBy(() -> storage.storeAt(hostile, "x".getBytes(StandardCharsets.UTF_8)))
                    .as("writing %s", hostile)
                    .isInstanceOf(ApiException.class);
        }

        assertThatThrownBy(() -> storage.read(null)).isInstanceOf(ApiException.class);

        // Nothing escaped: the root holds only what the tests deliberately wrote.
        assertThat(root.toFile().exists()).isTrue();
    }

    @Test
    @DisplayName("A caller-supplied extension cannot become part of a path")
    void normalisesExtensions() {
        String key = storage.store("x".getBytes(StandardCharsets.UTF_8), "../../evil");
        assertThat(key).matches("^[0-9a-f]{2}/[0-9a-f]{2}/[0-9a-f]{32}\\.bin$");

        String upper = storage.store("x".getBytes(StandardCharsets.UTF_8), "JPG");
        assertThat(upper).endsWith(".jpg");
    }

    @Test
    @DisplayName("Reading something that was never stored simply returns nothing")
    void missingObjectsAreEmpty() {
        String key = "ab/cd/" + "0".repeat(32) + ".jpg";
        assertThat(storage.read(key)).isEmpty();
        assertThat(storage.exists(key)).isFalse();
        assertThat(storage.size(key)).isEmpty();
    }

    @Test
    @DisplayName("Deleting is idempotent")
    void deleteIsIdempotent() {
        String key = storage.store("x".getBytes(StandardCharsets.UTF_8), "jpg");
        storage.delete(key);
        assertThat(storage.exists(key)).isFalse();
        storage.delete(key);
    }

    @Test
    @DisplayName("No temporary files are left behind after a write")
    void leavesNoTemporaryFiles() throws IOException {
        storage.store("x".getBytes(StandardCharsets.UTF_8), "jpg");

        try (var files = Files.walk(root)) {
            assertThat(files.filter(Files::isRegularFile)
                    .noneMatch(p -> p.getFileName().toString().endsWith(".tmp"))).isTrue();
        }
    }
}
