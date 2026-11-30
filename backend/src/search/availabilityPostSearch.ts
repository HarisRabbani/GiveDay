import { config } from '../config.js';
import { query, scalar } from '../db/db.js';
import type {
  AvailabilityPostType,
  BudgetPreference,
  EnvironmentPreference,
  PhysicalPreference,
} from '../domain/enums.js';
import type { AvailabilityPostRow } from '../domain/rows.js';
import { pageOf } from '../dto/page.js';
import { loadPostParts, toAvailabilityPostCard } from '../mapper/availabilityPostMapper.js';
import * as access from '../service/organisationAccess.js';
import { today } from '../support/clock.js';
import type { LocalDate, LocalTime } from '../support/time.js';
import { boundingBox } from './geoDistance.js';
import type { ResolvedLocation } from './opportunitySearchService.js';
import { gazetteer } from './ukLocationGazetteer.js';

/**
 * Volunteer availability discovery for organisations.
 *
 * Only a member of a verified organisation may search, and only approved, unexpired posts
 * are ever returned. There is no per-date slot to join against here: a post covers a date
 * range with a set of weekdays, so one `availability_post` row is one result.
 */

export const AVAILABILITY_SORT_ORDERS = ['SOONEST', 'DISTANCE', 'NEWEST', 'GROUP_SIZE'] as const;
export type AvailabilitySortOrder = (typeof AVAILABILITY_SORT_ORDERS)[number];

/** Every filter an organisation can apply when browsing volunteer availability. */
export interface AvailabilityPostSearchCriteria {
  textQuery: string | null;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  radiusKm: number | null;
  dateFrom: LocalDate | null;
  dateTo: LocalDate | null;
  weekdays: number[] | null;
  minVolunteers: number | null;
  maxVolunteers: number | null;
  activityTypeIds: string[] | null;
  causeTypeIds: string[] | null;
  skills: string[] | null;
  budgetPreference: BudgetPreference | null;
  environmentPreference: EnvironmentPreference | null;
  physicalPreference: PhysicalPreference | null;
  earliestStartBefore: LocalTime | null;
  latestFinishAfter: LocalTime | null;
  postType: AvailabilityPostType | null;
  sort: AvailabilitySortOrder | null;
}

/** The largest travel radius the database allows; see `availability_post_radius_chk`. */
const MAX_TRAVEL_RADIUS_KM = 500;

/**
 * The SQL for availability discovery. Every user value is a bound parameter.
 *
 * The travel-radius rule is the interesting part. A volunteer who will travel further than
 * the organisation searched should still be found, so a post matches when the real distance
 * is within the LARGER of the search radius and the post's own travel radius. The bounding
 * box pre-filter is therefore sized to max(search radius, 500km) - a superset the exact
 * Haversine comparison then narrows precisely.
 */
class AvailabilityPostSearchQueryBuilder {
  private readonly clauses: string[] = [];
  private readonly values: unknown[] = [];
  private centreLat = '';
  private centreLng = '';

  constructor(
    private readonly criteria: AvailabilityPostSearchCriteria,
    private readonly date: LocalDate,
    private readonly useDistance: boolean,
  ) {
    this.build();
  }

  private add(value: unknown, cast: string): string {
    this.values.push(value);
    return `$${this.values.length}::${cast}`;
  }

  private distanceKm(): string {
    return `(6371.0088 * 2 * asin(sqrt(
        power(sin(radians(p.latitude - ${this.centreLat}) / 2), 2)
        + cos(radians(${this.centreLat})) * cos(radians(p.latitude))
        * power(sin(radians(p.longitude - ${this.centreLng}) / 2), 2))))`;
  }

  private get where(): string {
    return 'where ' + this.clauses.join(' and ');
  }

  select(limit: number, offset: number): { sql: string; params: unknown[] } {
    const distance = this.useDistance ? this.distanceKm() : 'cast(null as double precision)';
    const params = [...this.values, limit, offset];
    return {
      sql:
        `select p.id as id, ${distance} as distance_km from availability_post p ${this.where} ` +
        `order by ${this.orderBy()} limit $${params.length - 1}::int offset $${params.length}::int`,
      params,
    };
  }

  count(): { sql: string; params: unknown[] } {
    return { sql: `select count(p.id) from availability_post p ${this.where}`, params: [...this.values] };
  }

  private orderBy(): string {
    switch (this.criteria.sort ?? 'SOONEST') {
      case 'DISTANCE':
        return this.useDistance ? 'distance_km asc nulls last, p.available_from asc, p.id asc' : 'p.available_from asc, p.id asc';
      case 'NEWEST':
        return 'p.created_at desc, p.id asc';
      case 'GROUP_SIZE':
        return 'p.volunteer_count desc, p.available_from asc, p.id asc';
      case 'SOONEST':
        return 'p.available_from asc, p.id asc';
    }
  }

  private build(): void {
    const { criteria } = this;
    // Only approved, unexpired posts are ever discoverable.
    this.clauses.push(`p.status = 'APPROVED'`, `p.expires_at >= ${this.add(this.date, 'date')}`);

    if (criteria.textQuery !== null && criteria.textQuery.trim() !== '') {
      const pattern = this.add(`%${criteria.textQuery.trim().toLowerCase()}%`, 'text');
      this.clauses.push(
        `(lower(coalesce(p.introduction, '')) like ${pattern} or lower(coalesce(p.company_name, '')) like ${pattern} ` +
          `or lower(coalesce(p.team_name, '')) like ${pattern} or lower(p.location_label) like ${pattern})`,
      );
    }

    if (this.useDistance) {
      const lat = criteria.latitude!;
      const lng = criteria.longitude!;
      const searchRadius = criteria.radiusKm ?? 25;
      // The box must contain every post that could match whatever its own travel radius,
      // so it is sized by the larger of the search radius and the maximum any post may set.
      const box = boundingBox(lat, lng, Math.max(searchRadius, MAX_TRAVEL_RADIUS_KM));
      this.centreLat = this.add(lat, 'float8');
      this.centreLng = this.add(lng, 'float8');
      this.clauses.push(
        `p.latitude between ${this.add(box.minLatitude, 'float8')} and ${this.add(box.maxLatitude, 'float8')}`,
        `p.longitude between ${this.add(box.minLongitude, 'float8')} and ${this.add(box.maxLongitude, 'float8')}`,
        `${this.distanceKm()} <= greatest(${this.add(searchRadius, 'float8')}, p.travel_radius_km)`,
      );
    }

    // Overlap with the searched window: the post's range must intersect it.
    if (criteria.dateFrom !== null) {
      this.clauses.push(`p.available_to >= ${this.add(criteria.dateFrom, 'date')}`);
    }
    if (criteria.dateTo !== null) {
      this.clauses.push(`p.available_from <= ${this.add(criteria.dateTo, 'date')}`);
    }
    if (criteria.weekdays !== null && criteria.weekdays.length > 0) {
      this.clauses.push(
        `exists (select 1 from availability_post_weekday w where w.availability_post_id = p.id and w.weekday = any(${this.add(criteria.weekdays, 'int[]')}))`,
      );
    }
    if (criteria.minVolunteers !== null) {
      this.clauses.push(`p.volunteer_count >= ${this.add(criteria.minVolunteers, 'int')}`);
    }
    if (criteria.maxVolunteers !== null) {
      this.clauses.push(`p.volunteer_count <= ${this.add(criteria.maxVolunteers, 'int')}`);
    }
    if (criteria.activityTypeIds !== null && criteria.activityTypeIds.length > 0) {
      this.clauses.push(
        `exists (select 1 from availability_post_activity_type pat where pat.availability_post_id = p.id and pat.activity_type_id = any(${this.add(criteria.activityTypeIds, 'uuid[]')}))`,
      );
    }
    if (criteria.causeTypeIds !== null && criteria.causeTypeIds.length > 0) {
      this.clauses.push(
        `exists (select 1 from availability_post_cause_type pct where pct.availability_post_id = p.id and pct.cause_type_id = any(${this.add(criteria.causeTypeIds, 'uuid[]')}))`,
      );
    }
    const skills = (criteria.skills ?? []).map((skill) => skill.toLowerCase().trim()).filter((skill) => skill !== '');
    if (skills.length > 0) {
      this.clauses.push(
        `exists (select 1 from availability_post_skill psk where psk.availability_post_id = p.id and lower(psk.skill) = any(${this.add(skills, 'text[]')}))`,
      );
    }
    if (criteria.budgetPreference !== null) {
      this.clauses.push(`p.budget_preference = ${this.add(criteria.budgetPreference, 'text')}`);
    }
    if (criteria.environmentPreference !== null) {
      this.clauses.push(`p.environment_preference = ${this.add(criteria.environmentPreference, 'text')}`);
    }
    if (criteria.physicalPreference !== null) {
      this.clauses.push(`p.physical_preference = ${this.add(criteria.physicalPreference, 'text')}`);
    }
    if (criteria.earliestStartBefore !== null) {
      // "Can start by 09:00": an unset earliest time (no preference) always qualifies, and a
      // stated one must be no later than the requested time.
      this.clauses.push(
        `(p.earliest_start_time is null or p.earliest_start_time <= ${this.add(criteria.earliestStartBefore, 'time')})`,
      );
    }
    if (criteria.latestFinishAfter !== null) {
      this.clauses.push(
        `(p.latest_finish_time is null or p.latest_finish_time >= ${this.add(criteria.latestFinishAfter, 'time')})`,
      );
    }
    if (criteria.postType !== null) {
      this.clauses.push(`p.post_type = ${this.add(criteria.postType, 'text')}`);
    }
  }
}

function clampPageSize(requested: number): number {
  const size = requested <= 0 ? config().search.defaultPageSize : requested;
  return Math.min(size, config().search.maxPageSize);
}

function resolveLocation(criteria: AvailabilityPostSearchCriteria): {
  criteria: AvailabilityPostSearchCriteria;
  location: ResolvedLocation | null;
  unresolved: boolean;
} {
  const radius = criteria.radiusKm ?? config().search.defaultRadiusKm;
  if (criteria.latitude !== null && criteria.longitude !== null) {
    return {
      criteria: { ...criteria, radiusKm: radius },
      location: { name: 'Selected location', latitude: criteria.latitude, longitude: criteria.longitude, radiusKm: radius },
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

export async function searchAvailability(
  viewerId: string,
  organisationId: string,
  criteria: AvailabilityPostSearchCriteria,
  page: number,
  pageSize: number,
) {
  await access.requireMember(viewerId, organisationId);
  await access.requireVerified(organisationId);
  const resolved = resolveLocation(criteria);
  const effective = resolved.criteria;
  const size = clampPageSize(pageSize);
  const effectivePage = Math.max(0, page);
  const useDistance = effective.latitude !== null && effective.longitude !== null;
  const builder = new AvailabilityPostSearchQueryBuilder(effective, today(), useDistance);
  const counted = builder.count();
  const total = await scalar(counted.sql, counted.params);
  let cards: ReturnType<typeof toAvailabilityPostCard>[] = [];
  if (total > 0) {
    const selected = builder.select(size, effectivePage * size);
    const matches = await query<{ id: string; distanceKm: number | null }>(selected.sql, selected.params);
    const posts = await query<AvailabilityPostRow>('select * from availability_post where id = any($1::uuid[])', [
      matches.map((match) => match.id),
    ]);
    const byId = new Map(posts.map((post) => [post.id, post]));
    const parts = await loadPostParts(posts);
    cards = matches
      .filter((match) => byId.has(match.id))
      .map((match) =>
        toAvailabilityPostCard(
          byId.get(match.id)!,
          parts.get(match.id)!,
          match.distanceKm === null ? null : Math.round(match.distanceKm * 10.0) / 10.0,
        ),
      );
  }
  return {
    results: pageOf(cards, effectivePage, size, total),
    resolvedLocation: resolved.location,
    locationUnresolved: resolved.unresolved,
  };
}
