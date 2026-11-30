import { readFileSync } from 'node:fs';
import { getLogger } from '../support/log.js';
import { resourcePath } from '../support/paths.js';

const log = getLogger('UkLocationGazetteer');

/** A resolved location: the matched place name and its approximate centre. */
export interface ResolvedLocation {
  name: string;
  latitude: number;
  longitude: number;
}

interface Entry {
  name: string;
  postcodeArea: string;
  latitude: number;
  longitude: number;
}

/**
 * Resolves a typed location such as "Manchester", "M1 4BT" or "BS" to approximate
 * coordinates, from a small bundled gazetteer rather than an external geocoding service.
 * That keeps search working offline and avoids a third-party dependency and its rate
 * limits. The coordinates are town-centre approximations used only to centre a search.
 */
export class UkLocationGazetteer {
  private readonly byName = new Map<string, Entry>();
  private readonly byPostcodeArea = new Map<string, Entry>();
  private readonly entries: Entry[] = [];

  constructor(csv: string = readFileSync(resourcePath('uk-locations.csv'), 'utf8')) {
    for (const line of csv.split(/\r?\n/)) {
      if (line.trim() === '' || line.startsWith('#')) {
        continue;
      }
      const parts = line.split(',');
      if (parts.length < 4) {
        continue;
      }
      const latitude = Number(parts[2].trim());
      const longitude = Number(parts[3].trim());
      if (parts[2].trim() === '' || parts[3].trim() === '' || Number.isNaN(latitude) || Number.isNaN(longitude)) {
        log.warn('Skipping malformed gazetteer line');
        continue;
      }
      const entry: Entry = {
        name: parts[0].trim(),
        postcodeArea: parts[1].trim().toUpperCase(),
        latitude,
        longitude,
      };
      this.entries.push(entry);
      const key = normalise(entry.name);
      if (!this.byName.has(key)) {
        this.byName.set(key, entry);
      }
      // First entry wins, so an area maps to its principal town.
      if (entry.postcodeArea !== '' && !this.byPostcodeArea.has(entry.postcodeArea)) {
        this.byPostcodeArea.set(entry.postcodeArea, entry);
      }
    }
    log.info('Loaded {} UK locations covering {} postcode areas', this.entries.length, this.byPostcodeArea.size);
  }

  /**
   * Resolves free text to coordinates: exact place name, then postcode area (the letter
   * prefix of a full or partial postcode), then a prefix match on place name. Undefined
   * when nothing matches - callers then search without a distance filter rather than
   * return nothing.
   */
  resolve(text: string | null | undefined): ResolvedLocation | undefined {
    if (text === null || text === undefined || text.trim() === '') {
      return undefined;
    }
    const trimmed = text.trim();
    const normalisedName = normalise(trimmed);
    const exact = this.byName.get(normalisedName);
    if (exact) {
      return toResolved(exact);
    }
    const area = postcodeArea(trimmed);
    if (area !== undefined) {
      const byArea = this.byPostcodeArea.get(area);
      if (byArea) {
        return toResolved(byArea);
      }
    }
    // A prefix match so "Newcastle" finds "Newcastle upon Tyne".
    const prefix = this.entries.find((entry) => normalise(entry.name).startsWith(normalisedName));
    return prefix ? toResolved(prefix) : undefined;
  }
}

const LETTER = /\p{L}/u;
const DIGIT = /\p{Nd}/u;

/**
 * The letter prefix of a UK postcode: the leading one or two letters of an outward code,
 * for example "M" from "M1 4BT" and "BS" from "bs16".
 */
export function postcodeArea(value: string): string | undefined {
  const compact = value.replace(/ /g, '').toUpperCase();
  if (compact === '' || !LETTER.test(compact[0])) {
    return undefined;
  }
  let letters = 0;
  while (letters < compact.length && letters < 2 && LETTER.test(compact[letters])) {
    letters++;
  }
  // A bare word with no digit after the letters is a place name, not a postcode, unless
  // it is exactly the one or two letters of an area code.
  const followedByDigit = compact.length > letters && DIGIT.test(compact[letters]);
  if (!followedByDigit && compact.length !== letters) {
    return undefined;
  }
  return compact.slice(0, letters);
}

function normalise(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, '')
    .trim();
}

function toResolved(entry: Entry): ResolvedLocation {
  return { name: entry.name, latitude: entry.latitude, longitude: entry.longitude };
}

let instance: UkLocationGazetteer | undefined;

export function gazetteer(): UkLocationGazetteer {
  instance ??= new UkLocationGazetteer();
  return instance;
}
