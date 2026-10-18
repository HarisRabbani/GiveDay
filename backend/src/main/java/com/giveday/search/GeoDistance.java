package com.giveday.search;

import java.math.BigDecimal;

/**
 * Great-circle distance helpers.
 *
 * <p>Latitude and longitude are stored as plain numeric columns, and distance is
 * computed with the Haversine formula. At GiveDay's scale this is accurate enough and
 * avoids a PostGIS dependency. The bounding box below lets a query discard most rows
 * with an index-friendly range scan before the trigonometry runs.
 */
public final class GeoDistance {

    public static final double EARTH_RADIUS_KM = 6371.0088;

    private GeoDistance() {
    }

    /** Distance in kilometres between two points. */
    public static double kilometresBetween(double lat1, double lon1, double lat2, double lon2) {
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double sinLat = Math.sin(dLat / 2);
        double sinLon = Math.sin(dLon / 2);
        double a = sinLat * sinLat
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2)) * sinLon * sinLon;
        return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1.0, Math.sqrt(a)));
    }

    public static Double kilometresBetween(BigDecimal lat1, BigDecimal lon1, BigDecimal lat2, BigDecimal lon2) {
        if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) {
            return null;
        }
        return kilometresBetween(lat1.doubleValue(), lon1.doubleValue(), lat2.doubleValue(), lon2.doubleValue());
    }

    /**
     * A latitude/longitude window that fully contains the given radius.
     *
     * <p>Used as a cheap pre-filter: rows outside the box cannot be within the radius,
     * and the box maps onto a plain indexed range comparison.
     */
    public record BoundingBox(double minLatitude, double maxLatitude,
                              double minLongitude, double maxLongitude) {
    }

    public static BoundingBox boundingBox(double latitude, double longitude, double radiusKm) {
        double latDelta = Math.toDegrees(radiusKm / EARTH_RADIUS_KM);
        // Longitude degrees shrink towards the poles; guard the division near them.
        double cosLat = Math.cos(Math.toRadians(latitude));
        double lonDelta = Math.abs(cosLat) < 1e-9
                ? 180.0
                : Math.toDegrees(radiusKm / (EARTH_RADIUS_KM * Math.abs(cosLat)));

        return new BoundingBox(
                clampLatitude(latitude - latDelta),
                clampLatitude(latitude + latDelta),
                clampLongitude(longitude - lonDelta),
                clampLongitude(longitude + lonDelta));
    }

    private static double clampLatitude(double value) {
        return Math.max(-90.0, Math.min(90.0, value));
    }

    private static double clampLongitude(double value) {
        return Math.max(-180.0, Math.min(180.0, value));
    }
}
