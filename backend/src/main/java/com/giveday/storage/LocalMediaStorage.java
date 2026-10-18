package com.giveday.storage;

import com.giveday.config.GiveDayProperties;
import com.giveday.support.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.Optional;

/**
 * Stores media on a configured local directory.
 *
 * <p>Storage keys are generated from random bytes, never from user input, and are
 * validated on every read so that a crafted key cannot escape the configured root.
 */
@Component
public class LocalMediaStorage implements MediaStorage {

    private static final Logger log = LoggerFactory.getLogger(LocalMediaStorage.class);
    private static final SecureRandom RANDOM = new SecureRandom();

    /**
     * Keys look like {@code ab/cd/abcdef...0123.jpg}, optionally with a {@code -thumb}
     * suffix for the generated thumbnail: hex only, two shard directories, nothing a
     * caller could steer.
     */
    private static final java.util.regex.Pattern SAFE_KEY =
            java.util.regex.Pattern.compile("^[0-9a-f]{2}/[0-9a-f]{2}/[0-9a-f]{32}(-thumb)?\\.[a-z0-9]{2,5}$");

    private final Path root;

    public LocalMediaStorage(GiveDayProperties properties) {
        this.root = Path.of(properties.storage().directory()).toAbsolutePath().normalize();
        try {
            Files.createDirectories(root);
        } catch (IOException e) {
            throw new IllegalStateException("Unable to create the media storage directory", e);
        }
        log.info("Media storage root: {}", root);
    }

    @Override
    public String store(byte[] content, String extension) {
        String safeExtension = normaliseExtension(extension);
        byte[] nameBytes = new byte[16];
        RANDOM.nextBytes(nameBytes);
        String name = HexFormat.of().formatHex(nameBytes);
        // Shard on the first four hex characters to keep directory sizes manageable.
        String key = name.substring(0, 2) + "/" + name.substring(2, 4) + "/" + name + "." + safeExtension;

        Path target = resolve(key);
        try {
            Files.createDirectories(target.getParent());
            Path temp = Files.createTempFile(target.getParent(), "upload-", ".tmp");
            Files.write(temp, content);
            Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new IllegalStateException("Unable to write media to storage", e);
        }
        return key;
    }

    @Override
    public void storeAt(String storageKey, byte[] content) {
        // resolve() rejects anything that is not a key of the shape this class generates,
        // so a derived key cannot be used to write outside the storage root.
        Path target = resolve(storageKey);
        try {
            Files.createDirectories(target.getParent());
            Path temp = Files.createTempFile(target.getParent(), "upload-", ".tmp");
            Files.write(temp, content);
            Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new IllegalStateException("Unable to write media to storage", e);
        }
    }

    @Override
    public Optional<InputStream> read(String storageKey) {
        Path path = resolve(storageKey);
        if (!Files.isRegularFile(path)) {
            return Optional.empty();
        }
        try {
            return Optional.of(Files.newInputStream(path));
        } catch (IOException e) {
            log.warn("Unable to read media object");
            return Optional.empty();
        }
    }

    @Override
    public Optional<Long> size(String storageKey) {
        Path path = resolve(storageKey);
        if (!Files.isRegularFile(path)) {
            return Optional.empty();
        }
        try {
            return Optional.of(Files.size(path));
        } catch (IOException e) {
            return Optional.empty();
        }
    }

    @Override
    public void delete(String storageKey) {
        try {
            Files.deleteIfExists(resolve(storageKey));
        } catch (IOException e) {
            log.warn("Unable to delete media object");
        }
    }

    @Override
    public boolean exists(String storageKey) {
        return Files.isRegularFile(resolve(storageKey));
    }

    /**
     * Resolves a key against the storage root, rejecting anything that is not a key this
     * class generated. This is the defence against path traversal: user input never
     * reaches the filesystem unchecked.
     */
    private Path resolve(String storageKey) {
        if (storageKey == null || !SAFE_KEY.matcher(storageKey).matches()) {
            throw ApiException.badRequest("media.invalid_key", "That media reference is not valid");
        }
        Path resolved = root.resolve(storageKey).normalize();
        if (!resolved.startsWith(root)) {
            throw ApiException.badRequest("media.invalid_key", "That media reference is not valid");
        }
        return resolved;
    }

    private String normaliseExtension(String extension) {
        if (extension == null) {
            return "bin";
        }
        String lower = extension.toLowerCase(java.util.Locale.ROOT).replace(".", "");
        return lower.matches("^[a-z0-9]{2,5}$") ? lower : "bin";
    }
}
