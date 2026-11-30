import type { CostFilter, EnvironmentType, TimeOfDay } from '../domain/enums.js';
import { ApiException } from '../support/apiException.js';
import type { LocalDate } from '../support/time.js';

export const SORT_ORDERS = ['SOONEST', 'DISTANCE', 'NEWEST', 'RATING', 'RELEVANCE'] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

/** A map viewport, used by the "search this area" interaction. */
export interface BoundingBox {
  minLongitude: number;
  minLatitude: number;
  maxLongitude: number;
  maxLatitude: number;
}

/**
 * Every filter the opportunity search understands. All fields are optional; null means "do
 * not filter on this". The same shape is produced by the public search endpoint, by a saved
 * search and by the saved-search alert job.
 */
export interface OpportunitySearchCriteria {
  textQuery: string | null;
  // Location. Explicit coordinates win over a typed location; a viewport wins over a radius.
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  radiusKm: number | null;
  viewport: BoundingBox | null;
  remote: boolean | null;
  // Dates and times, matched against real open slots.
  dateFrom: LocalDate | null;
  dateTo: LocalDate | null;
  timesOfDay: TimeOfDay[] | null;
  minDurationMinutes: number | null;
  maxDurationMinutes: number | null;
  groupSize: number | null;
  activityTypeIds: string[] | null;
  causeTypeIds: string[] | null;
  costs: CostFilter[] | null;
  environments: EnvironmentType[] | null;
  physicalLevels: string[] | null;
  skills: string[] | null;
  corporateFriendly: boolean | null;
  wheelchairAccessible: boolean | null;
  dbsRequired: boolean | null;
  trainingRequired: boolean | null;
  maxMinimumAge: number | null;
  parking: boolean | null;
  publicTransport: boolean | null;
  hasSpaces: boolean | null;
  noticeCompatible: boolean | null;
  sort: SortOrder | null;
}

export function emptyCriteria(overrides: Partial<OpportunitySearchCriteria> = {}): OpportunitySearchCriteria {
  return {
    textQuery: null,
    location: null,
    latitude: null,
    longitude: null,
    radiusKm: null,
    viewport: null,
    remote: null,
    dateFrom: null,
    dateTo: null,
    timesOfDay: null,
    minDurationMinutes: null,
    maxDurationMinutes: null,
    groupSize: null,
    activityTypeIds: null,
    causeTypeIds: null,
    costs: null,
    environments: null,
    physicalLevels: null,
    skills: null,
    corporateFriendly: null,
    wheelchairAccessible: null,
    dbsRequired: null,
    trainingRequired: null,
    maxMinimumAge: null,
    parking: null,
    publicTransport: null,
    hasSpaces: null,
    noticeCompatible: null,
    sort: null,
    ...overrides,
  };
}

/** Parses the `minLng,minLat,maxLng,maxLat` form used on the query string. */
export function parseBoundingBox(raw: string | null): BoundingBox | null {
  if (raw === null || raw.trim() === '') {
    return null;
  }
  const parts = raw.split(',');
  if (parts.length !== 4) {
    throw ApiException.badRequest('search.invalid_bbox', 'A map area must be given as minLng,minLat,maxLng,maxLat');
  }
  const numbers = parts.map((part) => part.trim());
  if (numbers.some((part) => !/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(part))) {
    throw ApiException.badRequest('search.invalid_bbox', 'A map area must be given as four numbers');
  }
  const [minLng, minLat, maxLng, maxLat] = numbers.map(Number);
  return {
    minLongitude: Math.min(minLng, maxLng),
    minLatitude: Math.min(minLat, maxLat),
    maxLongitude: Math.max(minLng, maxLng),
    maxLatitude: Math.max(minLat, maxLat),
  };
}

export function hasCoordinates(criteria: OpportunitySearchCriteria): boolean {
  return criteria.latitude !== null && criteria.longitude !== null;
}

function hasText(criteria: OpportunitySearchCriteria): boolean {
  return criteria.textQuery !== null && criteria.textQuery.trim() !== '';
}

/**
 * The sort actually applied. With no explicit sort, a text query implies the best match
 * first; without one there is no relevance to sort by, so the soonest date is the default.
 * RELEVANCE asked for without a text query degrades to SOONEST rather than failing.
 */
export function effectiveSort(criteria: OpportunitySearchCriteria): SortOrder {
  if (criteria.sort === null) {
    return hasText(criteria) ? 'RELEVANCE' : 'SOONEST';
  }
  if (criteria.sort === 'RELEVANCE' && !hasText(criteria)) {
    return 'SOONEST';
  }
  return criteria.sort;
}
