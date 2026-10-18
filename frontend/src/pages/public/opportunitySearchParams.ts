import type { OpportunitySearchParams, OpportunitySearchSort } from '../../api/search';

export type ViewMode = 'list' | 'map' | 'split';

/** Everything the search page keeps in the URL: the API filters plus UI-only view/page/sort state. */
export interface SearchFilters extends OpportunitySearchParams {
  view: ViewMode;
}

const ARRAY_PARAMS = [
  'timeOfDay',
  'activityTypeIds',
  'causeTypeIds',
  'cost',
  'environment',
  'physicalLevel',
] as const;
const NUMBER_PARAMS = [
  'radiusKm',
  'groupSize',
  'minDurationMinutes',
  'maxDurationMinutes',
  'page',
  'pageSize',
] as const;
const BOOLEAN_PARAMS = [
  'corporateFriendly',
  'wheelchairAccessible',
  'hasSpaces',
  'parking',
  'publicTransport',
] as const;
const STRING_PARAMS = ['location', 'dateFrom', 'dateTo', 'bbox'] as const;

export const DEFAULT_PAGE_SIZE = 12;

function parseBoolean(raw: string | null): boolean | undefined {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return undefined;
}

/** Parses the URL's query string into the typed filter state the search page renders from. */
export function parseFilters(searchParams: URLSearchParams): SearchFilters {
  const filters: SearchFilters = {
    view: (searchParams.get('view') as ViewMode | null) ?? 'list',
    page: Number(searchParams.get('page') ?? '1') || 1,
    pageSize: DEFAULT_PAGE_SIZE,
    sort: (searchParams.get('sort') as OpportunitySearchSort | null) ?? 'SOONEST',
  };

  for (const key of STRING_PARAMS) {
    const value = searchParams.get(key);
    if (value) filters[key] = value;
  }
  for (const key of NUMBER_PARAMS) {
    const value = searchParams.get(key);
    if (value !== null && value !== '') {
      const parsed = Number(value);
      if (!Number.isNaN(parsed)) filters[key] = parsed;
    }
  }
  for (const key of BOOLEAN_PARAMS) {
    const parsed = parseBoolean(searchParams.get(key));
    if (parsed !== undefined) filters[key] = parsed;
  }
  const dbsNotRequired = parseBoolean(searchParams.get('dbsNotRequired'));
  if (dbsNotRequired) filters.dbsRequired = false;
  for (const key of ARRAY_PARAMS) {
    const values = searchParams.getAll(key);
    if (values.length > 0) filters[key] = values as never;
  }

  return filters;
}

/** Serialises filter state back into a `URLSearchParams`, dropping anything at its default. */
export function filtersToSearchParams(filters: SearchFilters): URLSearchParams {
  const params = new URLSearchParams();

  if (filters.view !== 'list') params.set('view', filters.view);
  if (filters.sort && filters.sort !== 'SOONEST') params.set('sort', filters.sort);
  if (filters.page && filters.page !== 1) params.set('page', String(filters.page));

  for (const key of STRING_PARAMS) {
    const value = filters[key];
    if (value) params.set(key, String(value));
  }
  for (const key of NUMBER_PARAMS) {
    if (key === 'page' || key === 'pageSize') continue;
    const value = filters[key];
    if (value !== undefined) params.set(key, String(value));
  }
  for (const key of BOOLEAN_PARAMS) {
    if (filters[key] !== undefined) params.set(key, String(filters[key]));
  }
  if (filters.dbsRequired === false) params.set('dbsNotRequired', 'true');
  for (const key of ARRAY_PARAMS) {
    const values = filters[key];
    if (values) for (const value of values as string[]) params.append(key, value);
  }

  return params;
}

/** Strips the UI-only `view` field so the rest can be passed straight to `searchApi`. */
export function toSearchApiParams(filters: SearchFilters): OpportunitySearchParams {
  const { view, ...rest } = filters;
  void view;
  return rest;
}
