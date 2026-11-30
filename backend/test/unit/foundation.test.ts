import { describe, expect, it } from 'vitest';
import { loadConfig, parseCommandLine } from '../../src/config.js';
import { boundingBox, EARTH_RADIUS_KM, kilometresBetween } from '../../src/search/geoDistance.js';
import { UkLocationGazetteer } from '../../src/search/ukLocationGazetteer.js';

/** Unit tests for the foundation helpers: no app, no database. */
describe('command line flag', () => {
  it('translates the bare flag into the demo data setting', () => {
    expect(parseCommandLine(['--server.port=9000', '--create-with-dummy-data'])).toEqual({
      'server.port': '9000',
      'giveday.demo-data.enabled': 'true',
    });
    expect(loadConfig({}, ['--create-with-dummy-data']).demoData.enabled).toBe(true);
  });

  it('leaves other arguments untouched', () => {
    expect(parseCommandLine(['--server.port=9000'])).toEqual({ 'server.port': '9000' });
    expect(loadConfig({}, ['--server.port=9000']).demoData.enabled).toBe(false);
  });

  it('tolerates no arguments', () => {
    expect(parseCommandLine([])).toEqual({});
  });
});

describe('geo distance', () => {
  it('computes the known distance between London and Manchester', () => {
    // Roughly 262 km as the crow flies.
    const km = kilometresBetween(51.5074, -0.1278, 53.4808, -2.2426);
    expect(km).toBeGreaterThanOrEqual(255);
    expect(km).toBeLessThanOrEqual(270);
  });

  it('is zero for the same point', () => {
    expect(kilometresBetween(51.5, -0.1, 51.5, -0.1)).toBe(0);
  });

  it('builds a bounding box that fully contains the radius', () => {
    const lat = 53.4808;
    const lon = -2.2426;
    const radiusKm = 25;
    const box = boundingBox(lat, lon, radiusKm);
    const degrees = (radians: number) => (radians * 180) / Math.PI;
    // Every point exactly on the radius must fall inside the box.
    for (let bearing = 0; bearing < 360; bearing += 15) {
      const radians = (bearing * Math.PI) / 180;
      const dLat = degrees(radiusKm / EARTH_RADIUS_KM) * Math.cos(radians);
      const dLon = degrees(radiusKm / (EARTH_RADIUS_KM * Math.cos((lat * Math.PI) / 180))) * Math.sin(radians);
      expect(lat + dLat).toBeGreaterThanOrEqual(box.minLatitude);
      expect(lat + dLat).toBeLessThanOrEqual(box.maxLatitude);
      expect(lon + dLon).toBeGreaterThanOrEqual(box.minLongitude);
      expect(lon + dLon).toBeLessThanOrEqual(box.maxLongitude);
    }
  });

  it('keeps the bounding box within the valid coordinate range', () => {
    const box = boundingBox(89.9, 0, 500);
    expect(box.maxLatitude).toBeLessThanOrEqual(90);
    expect(box.minLongitude).toBeGreaterThanOrEqual(-180);
    expect(box.maxLongitude).toBeLessThanOrEqual(180);
  });
});

describe('UK location gazetteer', () => {
  const gazetteer = new UkLocationGazetteer();

  it('resolves a city by name', () => {
    const resolved = gazetteer.resolve('Manchester');
    expect(resolved).toBeDefined();
    expect(Math.abs(resolved!.latitude - 53.48)).toBeLessThanOrEqual(0.05);
  });

  it('resolves case and whitespace insensitively', () => {
    expect(gazetteer.resolve('  bristol ')).toBeDefined();
  });

  it('resolves a full postcode by its area', () => {
    expect(gazetteer.resolve('M1 4BT')?.name).toBe('Manchester');
  });

  it('resolves a bare postcode area', () => {
    expect(gazetteer.resolve('BS')).toBeDefined();
  });

  it('falls back to a prefix match', () => {
    expect(gazetteer.resolve('Newcastle')?.name).toBe('Newcastle upon Tyne');
  });

  it('returns nothing for something unknown', () => {
    expect(gazetteer.resolve('Atlantis')).toBeUndefined();
    expect(gazetteer.resolve('  ')).toBeUndefined();
    expect(gazetteer.resolve(null)).toBeUndefined();
  });
});
