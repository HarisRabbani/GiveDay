package com.giveday.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;

/**
 * Generates the random tokens used for email verification and password reset links,
 * and hashes them for storage.
 *
 * <p>Only the SHA-256 hash of a token is ever persisted ({@code email_verification_token
 * .token_hash}, {@code password_reset_token.token_hash}), so a database leak does not
 * hand out working tokens. The raw token exists only in the URL sent to the user and in
 * memory for the duration of the request that issues or redeems it.
 */
public final class SecureTokenGenerator {

    private static final int TOKEN_BYTES = 32;
    private static final SecureRandom RANDOM = new SecureRandom();

    private SecureTokenGenerator() {
    }

    /** A random, URL-safe token with 256 bits of entropy. */
    public static String generate() {
        byte[] bytes = new byte[TOKEN_BYTES];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    /** The value stored in {@code token_hash}. Deterministic, so it doubles as a lookup key. */
    public static String hash(String rawToken) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashed = digest.digest(rawToken.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(hashed);
        } catch (NoSuchAlgorithmException e) {
            // SHA-256 is guaranteed to be available on every JVM; this is unreachable.
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }
}
