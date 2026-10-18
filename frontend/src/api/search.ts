import { apiClient } from './client';
import { toQuery } from './queryString';
import type { ActivityType, CauseType, PhysicalLevel } from './reference';
import type { OpportunitySlotResponse } from './slots';
import type {
  CostFilter,
  CostType,
  EnvironmentType,
  OrganisationSummary,
  PageResponse,
  TimeOfDay,
} from './types';

export type OpportunitySearchSort = 'RELEVANCE' | 'SOONEST' | 'DISTANCE' | 'NEWEST' | 'RATING';

/**
 * Mirrors every query parameter accepted by `GET /api/opportunities/search`
 * (see `OpportunitySearchController`). `date` is shorthand for a single-day
 * `dateFrom`/`dateTo` range on the backend; pass either that or a range, not both.
 */
export interface OpportunitySearchParams {
  q?: string;
  location?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  bbox?: string;
  remote?: boolean;
  date?: string;
  dateFrom?: string;
  dateTo?: string;
  beforeDate?: string;
  timeOfDay?: TimeOfDay[];
  groupSize?: number;
  activityTypeIds?: string[];
  causeTypeIds?: string[];
  cost?: CostFilter[];
  minDurationMinutes?: number;
  maxDurationMinutes?: number;
  environment?: EnvironmentType[];
  physicalLevel?: string[];
  corporateFriendly?: boolean;
  wheelchairAccessible?: boolean;
  dbsRequired?: boolean;
  trainingRequired?: boolean;
  maxMinimumAge?: number;
  skills?: string[];
  hasSpaces?: boolean;
  noticeCompatible?: boolean;
  parking?: boolean;
  publicTransport?: boolean;
  sort?: OpportunitySearchSort;
  page?: number;
  pageSize?: number;
}

/** Subset of {@link OpportunitySearchParams} accepted by `GET /api/opportunities/map`. */
export type OpportunityMapParams = Pick<
  OpportunitySearchParams,
  | 'q'
  | 'location'
  | 'lat'
  | 'lng'
  | 'radiusKm'
  | 'bbox'
  | 'remote'
  | 'dateFrom'
  | 'dateTo'
  | 'timeOfDay'
  | 'groupSize'
  | 'activityTypeIds'
  | 'causeTypeIds'
  | 'cost'
  | 'environment'
  | 'physicalLevel'
  | 'corporateFriendly'
  | 'wheelchairAccessible'
  | 'hasSpaces'
> & { limit?: number };

export interface OpportunityCardResponse {
  id: string;
  title: string;
  summary: string;
  organisation: OrganisationSummary;
  primaryImageMediaId: string | null;
  activityTypes: ActivityType[];
  causeTypes: CauseType[];
  city: string | null;
  postcode: string | null;
  latitude: number | null;
  longitude: number | null;
  remote: boolean;
  distanceKm: number | null;
  nextSlot: OpportunitySlotResponse | null;
  availableSlotCount: number;
  minGroupSize: number;
  maxGroupSize: number;
  costType: CostType;
  costAmount: number | null;
  physicalLevel: PhysicalLevel;
  environment: EnvironmentType;
  corporateFriendly: boolean;
  wheelchairAccessible: boolean;
  dbsRequired: boolean;
  ratingAverage: number | null;
  ratingCount: number;
  favourited: boolean;
}

export interface OpportunityMapPinResponse {
  id: string;
  title: string;
  organisationName: string;
  latitude: number;
  longitude: number;
  nextDate: string | null;
  costType: CostType;
}

export interface ResolvedLocation {
  name: string;
  latitude: number;
  longitude: number;
  radiusKm: number;
}

/** A page of results plus the location the search actually centred on (see backend doc comment). */
export interface OpportunitySearchResponse {
  results: PageResponse<OpportunityCardResponse>;
  resolvedLocation: ResolvedLocation | null;
  locationUnresolved: boolean;
}

export const searchApi = {
  search: (params: OpportunitySearchParams = {}) =>
    apiClient.get<OpportunitySearchResponse>(`/opportunities/search?${toQuery(params)}`),
  map: (params: OpportunityMapParams = {}) =>
    apiClient.get<OpportunityMapPinResponse[]>(`/opportunities/map?${toQuery(params)}`),
  featured: (limit = 6) =>
    apiClient.get<OpportunityCardResponse[]>(`/opportunities/featured?${toQuery({ limit })}`),
};
