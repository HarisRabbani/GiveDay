import { findById, insert, query, transaction, update } from '../db/db.js';
import type { SavedSearchRow } from '../domain/rows.js';
import type { SavedSearchBody } from '../dto/requests.js';
import { emptyCriteria, type OpportunitySearchCriteria } from '../search/opportunitySearchCriteria.js';
import { search as runSearch } from '../search/opportunitySearchService.js';
import { ApiException } from '../support/apiException.js';
import { compact } from '../support/collections.js';
import * as referenceData from './referenceDataService.js';

/**
 * Saved searches: the structured filter values a volunteer wants to be alerted about.
 * Stored in the same shape the search criteria use, so the alert job and the "run"
 * endpoint replay a saved search through the real search engine rather than a second,
 * parallel implementation.
 */

function blankToNull(value: string | null | undefined): string | null {
  return value === null || value === undefined || value.trim() === '' ? null : value.trim();
}

async function requireOwned(userId: string, id: string): Promise<SavedSearchRow> {
  const search = await findById<SavedSearchRow>('saved_search', id);
  if (!search) {
    throw ApiException.notFound('Saved search');
  }
  if (search.userId !== userId) {
    throw ApiException.forbidden('This is not your saved search');
  }
  return search;
}

async function applyRequest(request: SavedSearchBody) {
  const physicalLevel = request.physicalLevelCode == null ? null : await referenceData.resolvePhysicalLevel(request.physicalLevelCode);
  const activityIds = compact(request.activityTypeIds);
  const causeIds = compact(request.causeTypeIds);
  const activityTypes = activityIds.length === 0 ? [] : await referenceData.resolveActivityTypes(activityIds);
  const causeTypes = causeIds.length === 0 ? [] : await referenceData.resolveCauseTypes(causeIds);
  const columns: Partial<SavedSearchRow> = {
    name: request.name!.trim(),
    textQuery: blankToNull(request.textQuery),
    locationLabel: blankToNull(request.locationLabel),
    latitude: request.latitude,
    longitude: request.longitude,
    radiusKm: request.radiusKm,
    dateFrom: request.dateFrom,
    dateTo: request.dateTo,
    timeOfDay: request.timeOfDay,
    groupSize: request.groupSize,
    costFilter: request.costFilter,
    environment: request.environment,
    physicalLevelCode: physicalLevel?.code ?? null,
    corporateFriendly: request.corporateFriendly,
    wheelchairAccessible: request.wheelchairAccessible,
    dbsRequired: request.dbsRequired,
    remoteOnly: request.remoteOnly,
    minDurationMinutes: request.minDurationMinutes,
    maxDurationMinutes: request.maxDurationMinutes,
    alertsEnabled: request.alertsEnabled,
  };
  return { columns, activityTypeIds: activityTypes.map((type) => type.id), causeTypeIds: causeTypes.map((type) => type.id) };
}

async function saveLinks(searchId: string, activityTypeIds: string[], causeTypeIds: string[]): Promise<void> {
  await referenceData.replaceLinks('saved_search_activity_type', 'saved_search_id', 'activity_type_id', searchId, activityTypeIds);
  await referenceData.replaceLinks('saved_search_cause_type', 'saved_search_id', 'cause_type_id', searchId, causeTypeIds);
}

async function toResponse(search: SavedSearchRow) {
  const activityTypes = await referenceData.linkedActivityTypes('saved_search_activity_type', 'saved_search_id', [search.id]);
  const causeTypes = await referenceData.linkedCauseTypes('saved_search_cause_type', 'saved_search_id', [search.id]);
  return {
    id: search.id,
    name: search.name,
    textQuery: search.textQuery,
    locationLabel: search.locationLabel,
    latitude: search.latitude,
    longitude: search.longitude,
    radiusKm: search.radiusKm,
    dateFrom: search.dateFrom,
    dateTo: search.dateTo,
    timeOfDay: search.timeOfDay,
    groupSize: search.groupSize,
    costFilter: search.costFilter,
    environment: search.environment,
    physicalLevel: await referenceData.physicalLevelDto(search.physicalLevelCode),
    corporateFriendly: search.corporateFriendly,
    wheelchairAccessible: search.wheelchairAccessible,
    dbsRequired: search.dbsRequired,
    remoteOnly: search.remoteOnly,
    minDurationMinutes: search.minDurationMinutes,
    maxDurationMinutes: search.maxDurationMinutes,
    activityTypes: activityTypes.get(search.id) ?? [],
    causeTypes: causeTypes.get(search.id) ?? [],
    alertsEnabled: search.alertsEnabled,
    lastNotifiedAt: search.lastNotifiedAt,
    createdAt: search.createdAt,
    updatedAt: search.updatedAt,
  };
}

export async function create(userId: string, request: SavedSearchBody) {
  return transaction(async () => {
    const values = await applyRequest(request);
    const search = await insert<SavedSearchRow>('saved_search', { ...values.columns, userId } as SavedSearchRow);
    await saveLinks(search.id, values.activityTypeIds, values.causeTypeIds);
    return toResponse(search);
  });
}

export async function updateSavedSearch(userId: string, id: string, request: SavedSearchBody) {
  return transaction(async () => {
    const search = await requireOwned(userId, id);
    const values = await applyRequest(request);
    Object.assign(search, values.columns);
    await saveLinks(search.id, values.activityTypeIds, values.causeTypeIds);
    return toResponse(await update('saved_search', search));
  });
}

export async function deleteSavedSearch(userId: string, id: string): Promise<void> {
  await transaction(async () => {
    const search = await requireOwned(userId, id);
    await query('delete from saved_search where id = $1', [search.id]);
  });
}

export async function get(userId: string, id: string) {
  return toResponse(await requireOwned(userId, id));
}

export async function list(userId: string) {
  const searches = await query<SavedSearchRow>(
    'select * from saved_search where user_id = $1 order by created_at desc, id desc',
    [userId],
  );
  const responses = [];
  for (const search of searches) {
    responses.push(await toResponse(search));
  }
  return responses;
}

export async function run(userId: string, id: string, page: number, pageSize: number) {
  const search = await requireOwned(userId, id);
  return runSearch(await toCriteria(search), page, pageSize);
}

/** The stored filter values as the criteria the real search engine consumes. */
export async function toCriteria(search: SavedSearchRow): Promise<OpportunitySearchCriteria> {
  const activityTypes = await query<{ activityTypeId: string }>(
    'select activity_type_id from saved_search_activity_type where saved_search_id = $1',
    [search.id],
  );
  const causeTypes = await query<{ causeTypeId: string }>(
    'select cause_type_id from saved_search_cause_type where saved_search_id = $1',
    [search.id],
  );
  return emptyCriteria({
    textQuery: search.textQuery,
    location: search.locationLabel,
    latitude: search.latitude,
    longitude: search.longitude,
    radiusKm: search.radiusKm,
    remote: search.remoteOnly === true ? true : null,
    dateFrom: search.dateFrom,
    dateTo: search.dateTo,
    timesOfDay: search.timeOfDay === null ? null : [search.timeOfDay],
    minDurationMinutes: search.minDurationMinutes,
    maxDurationMinutes: search.maxDurationMinutes,
    groupSize: search.groupSize,
    activityTypeIds: activityTypes.length === 0 ? null : activityTypes.map((row) => row.activityTypeId),
    causeTypeIds: causeTypes.length === 0 ? null : causeTypes.map((row) => row.causeTypeId),
    costs: search.costFilter === null ? null : [search.costFilter],
    environments: search.environment === null ? null : [search.environment],
    physicalLevels: search.physicalLevelCode === null ? null : [search.physicalLevelCode],
    corporateFriendly: search.corporateFriendly,
    wheelchairAccessible: search.wheelchairAccessible,
    dbsRequired: search.dbsRequired,
    sort: 'SOONEST',
  });
}
