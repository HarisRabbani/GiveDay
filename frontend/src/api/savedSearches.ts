import { apiClient } from './client';
import { toQuery } from './queryString';
import type { ActivityType, CauseType, PhysicalLevel } from './reference';
import type { OpportunitySearchResponse } from './search';
import type { CostFilter, EnvironmentType, TimeOfDay } from './types';

/** Mirrors `SavedSearchRequest`; shared by create and update. */
export interface SavedSearchRequest {
  name: string;
  textQuery?: string;
  locationLabel?: string;
  latitude?: number;
  longitude?: number;
  radiusKm?: number;
  dateFrom?: string;
  dateTo?: string;
  timeOfDay?: TimeOfDay;
  groupSize?: number;
  costFilter?: CostFilter;
  environment?: EnvironmentType;
  physicalLevelCode?: string;
  corporateFriendly?: boolean;
  wheelchairAccessible?: boolean;
  dbsRequired?: boolean;
  remoteOnly?: boolean;
  minDurationMinutes?: number;
  maxDurationMinutes?: number;
  activityTypeIds?: string[];
  causeTypeIds?: string[];
  alertsEnabled?: boolean;
}

export interface SavedSearchResponse {
  id: string;
  name: string;
  textQuery: string | null;
  locationLabel: string | null;
  latitude: number | null;
  longitude: number | null;
  radiusKm: number | null;
  dateFrom: string | null;
  dateTo: string | null;
  timeOfDay: TimeOfDay | null;
  groupSize: number | null;
  costFilter: CostFilter | null;
  environment: EnvironmentType | null;
  physicalLevel: PhysicalLevel | null;
  corporateFriendly: boolean | null;
  wheelchairAccessible: boolean | null;
  dbsRequired: boolean | null;
  remoteOnly: boolean | null;
  minDurationMinutes: number | null;
  maxDurationMinutes: number | null;
  activityTypes: ActivityType[];
  causeTypes: CauseType[];
  alertsEnabled: boolean;
  lastNotifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const savedSearchesApi = {
  list: () => apiClient.get<SavedSearchResponse[]>('/saved-searches'),
  get: (id: string) => apiClient.get<SavedSearchResponse>(`/saved-searches/${id}`),
  create: (request: SavedSearchRequest) => apiClient.post<SavedSearchResponse>('/saved-searches', request),
  update: (id: string, request: SavedSearchRequest) =>
    apiClient.put<SavedSearchResponse>(`/saved-searches/${id}`, request),
  delete: (id: string) => apiClient.delete<void>(`/saved-searches/${id}`),
  /** Re-runs the saved search's filters against `GET /opportunities/search` for a fresh set of matches. */
  run: (id: string): Promise<OpportunitySearchResponse> => apiClient.post(`/saved-searches/${id}/run`),
};

/** Builds the `/opportunities` query string for a saved search, so "Run search" reuses the normal search page. */
export function savedSearchToQuery(search: SavedSearchResponse): string {
  return toQuery({
    q: search.textQuery ?? undefined,
    location: search.locationLabel ?? undefined,
    radiusKm: search.radiusKm ?? undefined,
    dateFrom: search.dateFrom ?? undefined,
    dateTo: search.dateTo ?? undefined,
    timeOfDay: search.timeOfDay ?? undefined,
    groupSize: search.groupSize ?? undefined,
    cost: search.costFilter ?? undefined,
    environment: search.environment ?? undefined,
    physicalLevel: search.physicalLevel?.code ?? undefined,
    corporateFriendly: search.corporateFriendly ?? undefined,
    wheelchairAccessible: search.wheelchairAccessible ?? undefined,
    dbsRequired: search.dbsRequired ?? undefined,
    remote: search.remoteOnly ?? undefined,
    activityTypeIds: search.activityTypes.map((a) => a.id),
    causeTypeIds: search.causeTypes.map((c) => c.id),
  });
}
