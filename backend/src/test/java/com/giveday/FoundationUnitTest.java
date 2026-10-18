package com.giveday;


import com.giveday.search.GeoDistance;
import com.giveday.search.UkLocationGazetteer;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Unit tests for the foundation helpers: no Spring context, no database.
 */
class FoundationUnitTest {

    @Nested
    @DisplayName("command line flag")
    class DummyDataFlag {

        @Test
        void translatesBareFlagIntoAPropertyArgument() {
            String[] result = GiveDayApplication.translateDummyDataFlag(
                    new String[] { "--server.port=9000", "--create-with-dummy-data" });

            assertThat(result).containsExactly("--server.port=9000", "--giveday.demo-data.enabled=true");
        }

        @Test
        void leavesOtherArgumentsUntouched() {
            String[] args = { "--server.port=9000" };
            assertThat(GiveDayApplication.translateDummyDataFlag(args)).containsExactly("--server.port=9000");
        }

        @Test
        void toleratesNullArguments() {
            assertThat(GiveDayApplication.translateDummyDataFlag(null)).isEmpty();
        }
    }

    @Nested
    @DisplayName("geo distance")
    class Distance {

        @Test
        void computesKnownDistanceBetweenLondonAndManchester() {
            // Roughly 262 km as the crow flies.
            double km = GeoDistance.kilometresBetween(51.5074, -0.1278, 53.4808, -2.2426);
            assertThat(km).isBetween(255.0, 270.0);
        }

        @Test
        void isZeroForTheSamePoint() {
            assertThat(GeoDistance.kilometresBetween(51.5, -0.1, 51.5, -0.1)).isZero();
        }

        @Test
        void boundingBoxFullyContainsTheRadius() {
            double lat = 53.4808;
            double lon = -2.2426;
            double radiusKm = 25;
            GeoDistance.BoundingBox box = GeoDistance.boundingBox(lat, lon, radiusKm);

            // Every point exactly on the radius must fall inside the box.
            for (int bearing = 0; bearing < 360; bearing += 15) {
                double radians = Math.toRadians(bearing);
                double dLat = Math.toDegrees(radiusKm / GeoDistance.EARTH_RADIUS_KM) * Math.cos(radians);
                double dLon = Math.toDegrees(radiusKm / (GeoDistance.EARTH_RADIUS_KM
                        * Math.cos(Math.toRadians(lat)))) * Math.sin(radians);
                assertThat(lat + dLat).isBetween(box.minLatitude(), box.maxLatitude());
                assertThat(lon + dLon).isBetween(box.minLongitude(), box.maxLongitude());
            }
        }

        @Test
        void boundingBoxStaysWithinValidCoordinateRange() {
            GeoDistance.BoundingBox box = GeoDistance.boundingBox(89.9, 0, 500);
            assertThat(box.maxLatitude()).isLessThanOrEqualTo(90.0);
            assertThat(box.minLongitude()).isGreaterThanOrEqualTo(-180.0);
            assertThat(box.maxLongitude()).isLessThanOrEqualTo(180.0);
        }
    }

    @Nested
    @DisplayName("UK location gazetteer")
    class Gazetteer {

        private final UkLocationGazetteer gazetteer = new UkLocationGazetteer();

        @Test
        void resolvesACityByName() {
            Optional<UkLocationGazetteer.Resolved> resolved = gazetteer.resolve("Manchester");
            assertThat(resolved).isPresent();
            assertThat(resolved.get().latitude()).isCloseTo(53.48, org.assertj.core.data.Offset.offset(0.05));
        }

        @Test
        void resolvesCaseAndWhitespaceInsensitively() {
            assertThat(gazetteer.resolve("  bristol ")).isPresent();
        }

        @Test
        void resolvesAFullPostcodeByItsArea() {
            Optional<UkLocationGazetteer.Resolved> resolved = gazetteer.resolve("M1 4BT");
            assertThat(resolved).isPresent();
            assertThat(resolved.get().name()).isEqualTo("Manchester");
        }

        @Test
        void resolvesABarePostcodeArea() {
            assertThat(gazetteer.resolve("BS")).isPresent();
        }

        @Test
        void fallsBackToAPrefixMatch() {
            Optional<UkLocationGazetteer.Resolved> resolved = gazetteer.resolve("Newcastle");
            assertThat(resolved).isPresent();
            assertThat(resolved.get().name()).isEqualTo("Newcastle upon Tyne");
        }

        @Test
        void returnsEmptyForSomethingUnknown() {
            assertThat(gazetteer.resolve("Atlantis")).isEmpty();
            assertThat(gazetteer.resolve("  ")).isEmpty();
            assertThat(gazetteer.resolve(null)).isEmpty();
        }
    }

}
