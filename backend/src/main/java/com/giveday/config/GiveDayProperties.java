package com.giveday.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;
import java.time.Period;
import java.util.List;

/**
 * Every configurable policy value for GiveDay, bound from {@code giveday.*}.
 * Nothing that an operator may reasonably want to change should be hard-coded
 * elsewhere in the application.
 */
@ConfigurationProperties(prefix = "giveday")
public record GiveDayProperties(
        @DefaultValue("http://localhost:8080") String appUrl,
        @DefaultValue DemoData demoData,
        @DefaultValue BootstrapAdmin bootstrapAdmin,
        @DefaultValue Storage storage,
        @DefaultValue Security security,
        @DefaultValue RateLimit rateLimit,
        @DefaultValue Tokens tokens,
        @DefaultValue Freshness freshness,
        @DefaultValue SavedSearch savedSearch,
        @DefaultValue Reminders reminders,
        @DefaultValue Invitations invitations,
        @DefaultValue Search search,
        @DefaultValue Email email,
        @DefaultValue Availability availability,
        @DefaultValue Waitlist waitlist) {

    public record DemoData(
            @DefaultValue("false") boolean enabled,
            @DefaultValue("false") boolean allowInProduction,
            @DefaultValue("demo-data-v1") String seedId,
            @DefaultValue("1") String seedVersion,
            @DefaultValue("20240101") long randomSeed) {
    }

    public record BootstrapAdmin(String email, String password) {

        public boolean isConfigured() {
            return email != null && !email.isBlank() && password != null && !password.isBlank();
        }
    }

    public record Storage(
            @DefaultValue("./data/uploads") String directory,
            @DefaultValue("8388608") long maxFileSizeBytes,
            @DefaultValue("10") int maxImagesPerEntity,
            @DefaultValue("2000") int maxImageDimension,
            @DefaultValue("480") int thumbnailDimension) {
    }

    public record Security(
            @DefaultValue("") String devOrigins,
            @DefaultValue("12") int bcryptStrength,
            @DefaultValue("") String trustedProxies,
            @DefaultValue(Security.DEFAULT_CSP) String contentSecurityPolicy) {

        /**
         * Defence in depth for a site that renders text other people wrote.
         *
         * <p>{@code style-src} allows inline styles because Leaflet and React both set
         * them on elements; scripts are given no such latitude, which is the part that
         * matters. The image allowance covers the OpenStreetMap tile servers the map uses
         * and the data/blob URIs Leaflet uses for its markers.
         *
         * <p>Set the property to blank to send no policy at all.
         */
        public static final String DEFAULT_CSP =
                "default-src 'self'; "
                        + "script-src 'self'; "
                        + "style-src 'self' 'unsafe-inline'; "
                        + "img-src 'self' data: blob: https://*.tile.openstreetmap.org; "
                        + "font-src 'self' data:; "
                        + "connect-src 'self'; "
                        + "object-src 'none'; "
                        + "base-uri 'self'; "
                        + "form-action 'self'; "
                        + "frame-ancestors 'none'";

        /** Development origins are comma separated; blank means same-origin only. */
        public List<String> devOriginList() {
            if (devOrigins == null || devOrigins.isBlank()) {
                return List.of();
            }
            return List.of(devOrigins.split(",")).stream().map(String::trim).filter(s -> !s.isBlank()).toList();
        }

        /**
         * Peers whose {@code X-Forwarded-For} header may be believed, comma separated.
         *
         * <p>Blank - the default - means the header is ignored entirely and the socket
         * address is used instead. That is the safe default: the header is trivially
         * forged, and believing it from an arbitrary client hands every caller an
         * unlimited supply of fresh rate-limit buckets. Set this only to the address of
         * the reverse proxy actually in front of the application.
         */
        public List<String> trustedProxyList() {
            if (trustedProxies == null || trustedProxies.isBlank()) {
                return List.of();
            }
            return List.of(trustedProxies.split(",")).stream()
                    .map(String::trim).filter(s -> !s.isBlank()).toList();
        }
    }

    public record RateLimit(
            @DefaultValue("true") boolean enabled,
            @DefaultValue("10") int loginPerMinute,
            @DefaultValue("5") int registrationPerHour,
            @DefaultValue("5") int passwordResetPerHour,
            @DefaultValue("20") int messagesPerMinute,
            @DefaultValue("10") int reportsPerHour) {
    }

    public record Tokens(
            @DefaultValue("PT48H") Duration emailVerificationTtl,
            @DefaultValue("PT2H") Duration passwordResetTtl) {
    }

    public record Freshness(
            @DefaultValue("P90D") Period staleAfter,
            @DefaultValue("P14D") Period remindBefore,
            @DefaultValue("0 15 2 * * *") String checkCron) {
    }

    public record SavedSearch(
            @DefaultValue("0 0 7 * * *") String alertCron,
            @DefaultValue("10") int maxOpportunitiesPerAlert) {
    }

    public record Reminders(
            @DefaultValue("0 30 6 * * *") String bookingCron,
            @DefaultValue("7,1") List<Integer> daysBefore) {
    }

    public record Invitations(
            @DefaultValue("21") int defaultTtlDays,
            @DefaultValue("0 20 2 * * *") String expiryCron) {
    }

    /** How a freed place is offered to the people waiting for it. */
    public record Waitlist(
            @DefaultValue("48") int offerTtlHours,
            @DefaultValue("0 5 * * * *") String reclaimCron) {
    }

    public record Search(
            @DefaultValue("20") int defaultPageSize,
            @DefaultValue("100") int maxPageSize,
            @DefaultValue("25") int defaultRadiusKm) {
    }

    public record Email(
            @DefaultValue("true") boolean enabled,
            @DefaultValue("no-reply@giveday.local") String fromAddress,
            @DefaultValue("GiveDay") String fromName) {
    }

    public record Availability(
            @DefaultValue("0 10 2 * * *") String expiryCron) {
    }
}
