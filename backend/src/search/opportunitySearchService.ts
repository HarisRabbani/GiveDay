import { config } from '../config.js';
import { query, scalar } from '../db/db.js';
import type { OpportunityRow, OpportunitySlotRow, OrganisationRow } from '../domain/rows.js';
import { pageOf, type PageResponse } from '../dto/page.js';
import { toSlotResponse } from '../mapper/opportunityMapper.js';
import { toOrganisationSummaryDto } from '../mapper/organisationMapper.js';
import { bookedCapacityBySlotIds } from '../repository/slotRepository.js';
import { findPrincipal } from '../security/currentUser.js';
import { linkedActivityTypes, linkedCauseTypes, physicalLevels } from '../service/referenceDataService.js';
import { today } from '../support/clock.js';
import { compareDates, compareTimes, isBefore, type LocalDate } from '../support/time.js';
import { emptyCriteria, hasCoordinates, type OpportunitySearchCriteria } from './opportunitySearchCriteria.js';
import { OpportunitySearchQueryBuilder } from './opportunitySearchQueryBuilder.js';
import { gazetteer } from './ukLocationGazetteer.js';

/**
 * Opportunity discovery. Runs the structured filter query, then loads everything the
 * result cards need in a small fixed number of batched queries rather than one per card.
 */

/** One matched opportunity id with the values its ordering was based on. */
interface Match {
  id: string;
  nextDate: LocalDate | null;
  distanceKm: number | null;
}

export interface ResolvedLocation {
  name: string;
  latitude: number;
  longitude: number;
  radiusKm: number;
}

export interface OpportunitySearchResponse {
  results: PageResponse<unknown>;
  resolvedLocation: ResolvedLocation | null;
  locationUnresolved: boolean;
}

function clampPageSize(requested: number): number {
  const size = requested <= 0 ? config().search.defaultPageSize : requested;
  return Math.min(size, config().search.maxPageSize);
}

async function runSearch(builder: OpportunitySearchQueryBuilder, offset: number, limit: number): Promise<Match[]> {
  const { sql, params } = builder.select(limit, offset);
  const rows = await query<{ id: string; nextDate: string | null; distanceKm: number | null }>(sql, params);
  return rows.map((row) => ({ id: row.id, nextDate: row.nextDate, distanceKm: row.distanceKm }));
}

async function count(builder: OpportunitySearchQueryBuilder): Promise<number> {
  const { sql, params } = builder.count();
  return scalar(sql, params);
}

export async function search(
  criteria: OpportunitySearchCriteria,
  page: number,
  pageSize: number,
): Promise<OpportunitySearchResponse> {
  const resolved = resolveLocation(criteria);
  const effective = resolved.criteria;
  const size = clampPageSize(pageSize);
  // Report the page actually served, not the one asked for.
  const effectivePage = Math.max(0, page);
  const useDistance = hasCoordinates(effective) && effective.viewport === null;
  const builder = new OpportunitySearchQueryBuilder(effective, today(), useDistance);
  const total = await count(builder);
  const matches = total === 0 ? [] : await runSearch(builder, effectivePage * size, size);
  const cards = await buildCards(matches);
  return {
    results: pageOf(cards, effectivePage, size, total),
    resolvedLocation: resolved.location,
    locationUnresolved: resolved.unresolved,
  };
}

/** Lightweight pins for the map view, with the same filters as the list. */
export async function mapPins(criteria: OpportunitySearchCriteria, limit: number) {
  const resolved = resolveLocation(criteria);
  const effective = resolved.criteria;
  const useDistance = hasCoordinates(effective) && effective.viewport === null;
  const builder = new OpportunitySearchQueryBuilder(effective, today(), useDistance);
  const matches = await runSearch(builder, 0, Math.max(1, Math.min(limit, 500)));
  if (matches.length === 0) {
    return [];
  }
  const opportunities = await loadOpportunities(matches.map((match) => match.id));
  const pins = [];
  for (const match of matches) {
    const entry = opportunities.get(match.id);
    if (!entry || entry.opportunity.latitude === null) {
      continue;
    }
    pins.push({
      id: entry.opportunity.id,
      title: entry.opportunity.title,
      organisationName: entry.organisation.name,
      latitude: entry.opportunity.latitude,
      longitude: entry.opportunity.longitude,
      nextDate: match.nextDate,
      costType: entry.opportunity.costType,
    });
  }
  return pins;
}

/**
 * The homepage strip. Must work against an entirely empty database, so it returns an empty
 * list rather than an error when there is nothing approved yet.
 */
export async function featured(limit: number) {
  const criteria = emptyCriteria({ hasSpaces: true, sort: 'SOONEST' });
  const builder = new OpportunitySearchQueryBuilder(criteria, today(), false);
  const matches = await runSearch(builder, 0, Math.max(1, Math.min(limit, 24)));
  return buildCards(matches);
}

/**
 * The live opportunities of one organisation, for its public profile - exactly the same
 * visibility rules as search: approved, verified, with a real upcoming date.
 */
export async function publicListForOrganisation(organisationId: string, page: number, pageSize: number) {
  const size = clampPageSize(pageSize);
  const criteria = emptyCriteria({ sort: 'SOONEST' });
  const builder = new OpportunitySearchQueryBuilder(criteria, today(), false, organisationId);
  const total = await count(builder);
  const effectivePage = Math.max(0, page);
  const matches = total === 0 ? [] : await runSearch(builder, effectivePage * size, size);
  return pageOf(await buildCards(matches), effectivePage, size, total);
}

// ------------------------------------------------------------------ card assembly

async function loadOpportunities(
  ids: string[],
): Promise<Map<string, { opportunity: OpportunityRow; organisation: OrganisationRow }>> {
  const rows = await query<OpportunityRow>('select * from opportunity where id = any($1::uuid[])', [ids]);
  const organisations = await query<OrganisationRow>('select * from organisation where id = any($1::uuid[])', [
    [...new Set(rows.map((row) => row.organisationId))],
  ]);
  const byOrganisation = new Map(organisations.map((organisation) => [organisation.id, organisation]));
  return new Map(
    rows.map((row) => [row.id, { opportunity: row, organisation: byOrganisation.get(row.organisationId)! }]),
  );
}

/** The image a card shows: the primary one, else the lowest sort order. */
async function loadPrimaryImages(ids: string[]): Promise<Map<string, string>> {
  const rows = await query<{ opportunityId: string; mediaId: string }>(
    `select distinct on (opportunity_id) opportunity_id, media_id from opportunity_image
      where opportunity_id = any($1::uuid[])
      order by opportunity_id, primary_image desc, sort_order asc, created_at, id`,
    [ids],
  );
  return new Map(rows.map((row) => [row.opportunityId, row.mediaId]));
}

async function loadUpcomingSlots(ids: string[]): Promise<Map<string, OpportunitySlotRow[]>> {
  const rows = await query<OpportunitySlotRow>(
    `select * from opportunity_slot where opportunity_id = any($1::uuid[]) and status = 'OPEN' and slot_date >= $2
      order by slot_date asc, start_time asc`,
    [ids, today()],
  );
  const result = new Map<string, OpportunitySlotRow[]>();
  for (const id of ids) {
    result.set(id, []);
  }
  for (const row of rows) {
    result.get(row.opportunityId)?.push(row);
  }
  return result;
}

async function loadFavourites(ids: string[]): Promise<Set<string>> {
  const viewer = findPrincipal()?.id;
  if (viewer === undefined) {
    return new Set();
  }
  const rows = await query<{ opportunityId: string }>(
    'select opportunity_id from favourite_opportunity where user_id = $1 and opportunity_id = any($2::uuid[])',
    [viewer, ids],
  );
  return new Set(rows.map((row) => row.opportunityId));
}

function roundDistance(distanceKm: number | null): number | null {
  return distanceKm === null ? null : Math.round(distanceKm * 10.0) / 10.0;
}

async function buildCards(matches: Match[]) {
  if (matches.length === 0) {
    return [];
  }
  const ids = matches.map((match) => match.id);
  const opportunities = await loadOpportunities(ids);
  const primaryImages = await loadPrimaryImages(ids);
  const upcomingSlots = await loadUpcomingSlots(ids);
  const booked = await bookedCapacityBySlotIds([...upcomingSlots.values()].flat().map((slot) => slot.id));
  const favourited = await loadFavourites(ids);
  const activityTypes = await linkedActivityTypes('opportunity_activity_type', 'opportunity_id', ids);
  const causeTypes = await linkedCauseTypes('opportunity_cause_type', 'opportunity_id', ids);
  const levels = new Map((await physicalLevels()).map((level) => [level.code, level]));
  const date = today();
  const cards = [];
  for (const match of matches) {
    const entry = opportunities.get(match.id);
    if (!entry) {
      continue;
    }
    const { opportunity, organisation } = entry;
    const slots = upcomingSlots.get(match.id) ?? [];
    // The card shows the slot the search actually matched on where possible.
    const candidates = slots.filter((slot) => match.nextDate === null || !isBefore(slot.slotDate, match.nextDate));
    const next =
      candidates.sort(
        (a, b) => compareDates(a.slotDate, b.slotDate) || compareTimes(a.startTime, b.startTime),
      )[0] ?? slots[0];
    cards.push({
      id: opportunity.id,
      title: opportunity.title,
      summary: opportunity.summary,
      organisation: toOrganisationSummaryDto(organisation),
      primaryImageMediaId: primaryImages.get(opportunity.id) ?? null,
      activityTypes: activityTypes.get(opportunity.id) ?? [],
      causeTypes: causeTypes.get(opportunity.id) ?? [],
      city: opportunity.city,
      postcode: opportunity.postcode,
      latitude: opportunity.latitude,
      longitude: opportunity.longitude,
      remote: opportunity.remote,
      distanceKm: roundDistance(match.distanceKm),
      nextSlot: next ? toSlotResponse(next, booked.get(next.id) ?? 0, date, opportunity.minNoticeDays) : null,
      availableSlotCount: slots.length,
      minGroupSize: opportunity.minGroupSize,
      maxGroupSize: opportunity.maxGroupSize,
      costType: opportunity.costType,
      costAmount: opportunity.costAmount,
      physicalLevel: levels.get(opportunity.physicalLevelCode) ?? null,
      environment: opportunity.environment,
      corporateFriendly: opportunity.corporateFriendly,
      wheelchairAccessible: opportunity.wheelchairAccessible,
      dbsRequired: opportunity.dbsRequired,
      ratingAverage: opportunity.ratingAverage,
      ratingCount: opportunity.ratingCount,
      favourited: favourited.has(opportunity.id),
    });
  }
  return cards;
}

// ------------------------------------------------------------------ location

/**
 * Where the search is centred. Explicit coordinates win; otherwise the typed location is
 * looked up in the bundled gazetteer. If it cannot be resolved the search still runs,
 * without a distance filter, so the user gets results rather than an empty page.
 */
function resolveLocation(criteria: OpportunitySearchCriteria): {
  criteria: OpportunitySearchCriteria;
  location: ResolvedLocation | null;
  unresolved: boolean;
} {
  const radius = criteria.radiusKm ?? config().search.defaultRadiusKm;
  if (hasCoordinates(criteria)) {
    return {
      criteria: { ...criteria, radiusKm: radius },
      location: { name: 'Selected location', latitude: criteria.latitude!, longitude: criteria.longitude!, radiusKm: radius },
      unresolved: false,
    };
  }
  if (criteria.location === null || criteria.location.trim() === '') {
    return { criteria, location: null, unresolved: false };
  }
  const place = gazetteer().resolve(criteria.location);
  if (!place) {
    return { criteria, location: null, unresolved: true };
  }
  return {
    criteria: { ...criteria, latitude: place.latitude, longitude: place.longitude, radiusKm: radius },
    location: { name: place.name, latitude: place.latitude, longitude: place.longitude, radiusKm: radius },
    unresolved: false,
  };
}
