package com.giveday.security;

import com.giveday.config.GiveDayProperties;
import com.giveday.support.ApiException;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Fixed-window rate limiter held in memory.
 *
 * <p>GiveDay deploys as a single application container, so an in-process limiter is the
 * right size for the problem; no Redis is introduced for this. Each key carries the
 * absolute instant at which its window expires, so expired buckets can be swept lazily
 * and the map stays bounded without a background thread.
 */
@Component
public class RateLimiter {

    /** One counter bucket: a named limit, the caller, and when this window ends. */
    private record Key(String bucket, String identity, long windowEndEpochSecond) {
    }

    private final Map<Key, AtomicInteger> counters = new ConcurrentHashMap<>();
    private final GiveDayProperties properties;
    private volatile Instant lastSweep = Instant.EPOCH;

    public RateLimiter(GiveDayProperties properties) {
        this.properties = properties;
    }

    /**
     * Records one attempt and throws 429 when {@code limit} attempts have already been
     * made by {@code identity} within the current window.
     */
    public void check(String bucket, String identity, int limit, Duration window) {
        if (!properties.rateLimit().enabled()) {
            return;
        }
        Instant now = Instant.now();
        sweepIfDue(now);

        long windowSeconds = Math.max(1, window.toSeconds());
        long windowEnd = ((now.getEpochSecond() / windowSeconds) + 1) * windowSeconds;
        Key key = new Key(bucket, identity == null ? "anonymous" : identity, windowEnd);

        int used = counters.computeIfAbsent(key, ignored -> new AtomicInteger()).incrementAndGet();
        if (used > limit) {
            throw ApiException.tooManyRequests("Too many attempts. Please wait a moment and try again.");
        }
    }

    public void checkLogin(String identity) {
        check("login", identity, properties.rateLimit().loginPerMinute(), Duration.ofMinutes(1));
    }

    public void checkRegistration(String identity) {
        check("registration", identity, properties.rateLimit().registrationPerHour(), Duration.ofHours(1));
    }

    public void checkPasswordReset(String identity) {
        check("password-reset", identity, properties.rateLimit().passwordResetPerHour(), Duration.ofHours(1));
    }

    public void checkMessage(String identity) {
        check("message", identity, properties.rateLimit().messagesPerMinute(), Duration.ofMinutes(1));
    }

    public void checkReport(String identity) {
        check("report", identity, properties.rateLimit().reportsPerHour(), Duration.ofHours(1));
    }

    /** Drops every bucket whose window has already ended. Runs at most once a minute. */
    private void sweepIfDue(Instant now) {
        if (Duration.between(lastSweep, now).toMinutes() < 1) {
            return;
        }
        synchronized (this) {
            if (Duration.between(lastSweep, now).toMinutes() < 1) {
                return;
            }
            lastSweep = now;
            long nowSeconds = now.getEpochSecond();
            counters.keySet().removeIf(key -> key.windowEndEpochSecond() <= nowSeconds);
        }
    }
}
