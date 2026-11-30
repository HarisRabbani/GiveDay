/**
 * Great-circle distance helpers. Latitude and longitude are plain numeric columns and
 * distance is the Haversine formula: accurate enough at GiveDay's scale, and no PostGIS.
 * The bounding box lets a query discard most rows with an index-friendly range scan before
 * the trigonometry runs.
 */

export const EARTH_RADIUS_KM = 6371.0088;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const toDegrees = (radians: number) => (radians * 180) / Math.PI;

/** Distance in kilometres between two points. */
export function kilometresBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const a = sinLat * sinLat + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1.0, Math.sqrt(a)));
}

export function nullableKilometresBetween(
  lat1: number | null,
  lon1: number | null,
  lat2: number | null,
  lon2: number | null,
): number | null {
  if (lat1 === null || lon1 === null || lat2 === null || lon2 === null) {
    return null;
  }
  return kilometresBetween(lat1, lon1, lat2, lon2);
}

export interface GeoBoundingBox {
  minLatitude: number;
  maxLatitude: number;
  minLongitude: number;
  maxLongitude: number;
}

/** A latitude/longitude window that fully contains the given radius. */
export function boundingBox(latitude: number, longitude: number, radiusKm: number): GeoBoundingBox {
  const latDelta = toDegrees(radiusKm / EARTH_RADIUS_KM);
  // Longitude degrees shrink towards the poles; guard the division near them.
  const cosLat = Math.cos(toRadians(latitude));
  const lonDelta =
    Math.abs(cosLat) < 1e-9 ? 180.0 : toDegrees(radiusKm / (EARTH_RADIUS_KM * Math.abs(cosLat)));
  return {
    minLatitude: clamp(latitude - latDelta, -90, 90),
    maxLatitude: clamp(latitude + latDelta, -90, 90),
    minLongitude: clamp(longitude - lonDelta, -180, 180),
    maxLongitude: clamp(longitude + lonDelta, -180, 180),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
