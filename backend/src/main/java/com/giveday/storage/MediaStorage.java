package com.giveday.storage;

import java.io.InputStream;
import java.util.Optional;

/**
 * Storage abstraction for uploaded media.
 *
 * <p>V1 ships a local filesystem implementation. The interface is deliberately narrow
 * and key-based so that an object-store implementation could be added later without
 * touching callers; no cloud SDK is pulled in now.
 */
public interface MediaStorage {

    /**
     * Stores the given bytes and returns the opaque storage key used to read them back.
     * Implementations generate the key themselves — caller-supplied filenames are never
     * used as a path.
     */
    String store(byte[] content, String extension);

    /**
     * Stores content under a key derived from one this storage already generated, used for
     * the thumbnail that sits beside a full-size image. The key is validated exactly as on
     * read, so it still cannot be used to write outside the storage root.
     */
    void storeAt(String storageKey, byte[] content);

    Optional<InputStream> read(String storageKey);

    /** Size in bytes, or empty if the object does not exist. */
    Optional<Long> size(String storageKey);

    void delete(String storageKey);

    boolean exists(String storageKey);
}
