import type { LocalDate } from '../support/time.js';
import { boundingBox } from './geoDistance.js';
import { effectiveSort, type OpportunitySearchCriteria } from './opportunitySearchCriteria.js';

/**
 * Builds the SQL for opportunity search.
 *
 * Every fragment is a constant and every user value is a bound parameter - nothing a
 * caller supplies is ever concatenated into the statement. The query joins real
 * `opportunity_slot` rows rather than any opportunity-level date range, because "is there
 * actually something on the 14th with room for three of us" is the question this product
 * exists to answer.
 */

/** Remaining places on a slot: capacity minus the accepted bookings against it. */
const REMAINING_CAPACITY = `(s.capacity - coalesce((
    select sum(b.party_size) from booking b
    where b.slot_id = s.id and b.status = 'ACCEPTED'), 0))`;

class Parameters {
  readonly values: unknown[] = [];

  add(value: unknown, cast: string): string {
    this.values.push(value);
    return `$${this.values.length}::${cast}`;
  }
}

export class OpportunitySearchQueryBuilder {
  private readonly clauses: string[] = [];
  private readonly parameters = new Parameters();
  private centreLat = '';
  private centreLng = '';
  private textQuery = '';

  /**
   * @param organisationId when given, restricts results to that organisation - used by the
   *                       public organisation profile.
   */
  constructor(
    private readonly criteria: OpportunitySearchCriteria,
    private readonly today: LocalDate,
    private readonly useDistance: boolean,
    private readonly organisationId: string | null = null,
  ) {
    this.build();
  }

  private get where(): string {
    return 'where ' + this.clauses.join(' and ');
  }

  /** Haversine distance in kilometres from the search centre to the opportunity. */
  private distanceKm(): string {
    return `(6371.0088 * 2 * asin(sqrt(
        power(sin(radians(o.latitude - ${this.centreLat}) / 2), 2)
        + cos(radians(${this.centreLat})) * cos(radians(o.latitude))
        * power(sin(radians(o.longitude - ${this.centreLng}) / 2), 2))))`;
  }

  /**
   * Text-match quality, against the same GIN-indexed vector the filter uses. `ts_rank_cd`
   * accounts for how close the matched terms sit to one another, so "beach clean" prefers
   * a listing about cleaning a beach over one that mentions each in different paragraphs.
   */
  private relevanceRank(): string {
    return `ts_rank_cd(to_tsvector('english', coalesce(o.search_text, '')), plainto_tsquery('english', ${this.textQuery}))`;
  }

  /** One row per opportunity with its next matching date and distance, one page of them. */
  select(limit: number, offset: number): { sql: string; params: unknown[] } {
    const distance = this.useDistance ? this.distanceKm() : 'cast(null as double precision)';
    const relevance = this.hasTextQuery() ? `max(${this.relevanceRank()})` : 'cast(null as double precision)';
    const params = [...this.parameters.values, limit, offset];
    const sql =
      `select o.id as id, min(s.slot_date) as next_date, ${distance} as distance_km, ${relevance} as relevance, ` +
      'max(o.published_at) as published_at, max(o.rating_average) as rating_average, max(o.rating_count) as rating_count ' +
      'from opportunity o join organisation org on org.id = o.organisation_id ' +
      'join opportunity_slot s on s.opportunity_id = o.id ' +
      this.where +
      ' group by o.id' +
      (this.useDistance ? ', o.latitude, o.longitude' : '') +
      ` order by ${this.orderBy()} limit $${params.length - 1}::int offset $${params.length}::int`;
    return { sql, params };
  }

  count(): { sql: string; params: unknown[] } {
    return {
      sql:
        'select count(distinct o.id) from opportunity o join organisation org on org.id = o.organisation_id ' +
        'join opportunity_slot s on s.opportunity_id = o.id ' +
        this.where,
      params: [...this.parameters.values],
    };
  }

  /**
   * How results are ordered. With a text query and a location - "gardening near
   * Manchester" - the rule is: distance filters, relevance orders. The radius has already
   * excluded anything too far, so among the rest the question is which best matches what
   * was asked; distance breaks ties. A blended score was rejected on purpose: the weighting
   * would be arbitrary, it cannot be explained, and it lets an irrelevant opportunity round
   * the corner beat a relevant one twenty minutes away.
   */
  private orderBy(): string {
    const relevanceFirst =
      'relevance desc nulls last' + (this.useDistance ? ', distance_km asc nulls last' : '') + ', next_date asc, o.id asc';
    switch (effectiveSort(this.criteria)) {
      case 'DISTANCE':
        return this.useDistance ? 'distance_km asc nulls last, next_date asc, o.id asc' : 'next_date asc, o.id asc';
      case 'NEWEST':
        return 'published_at desc nulls last, next_date asc, o.id asc';
      case 'RATING':
        return 'rating_average desc nulls last, rating_count desc, next_date asc, o.id asc';
      case 'RELEVANCE':
        return relevanceFirst;
      case 'SOONEST':
        return 'next_date asc, o.id asc';
    }
  }

  private hasTextQuery(): boolean {
    return this.criteria.textQuery !== null && this.criteria.textQuery.trim() !== '';
  }

  private build(): void {
    const { criteria } = this;
    // Only approved listings from verified organisations are ever publicly searchable.
    this.clauses.push(`o.moderation_status = 'APPROVED'`, `org.status = 'VERIFIED'`);
    // A date filter always runs against genuinely bookable, future slots.
    const today = this.parameters.add(this.today, 'date');
    this.clauses.push(`s.status = 'OPEN'`, `s.slot_date >= ${today}`);

    if (this.hasTextQuery()) {
      // plainto_tsquery treats arbitrary input as a literal phrase, so a user cannot inject
      // query operators.
      this.textQuery = this.parameters.add(criteria.textQuery!.trim(), 'text');
      this.clauses.push(
        `to_tsvector('english', coalesce(o.search_text, '')) @@ plainto_tsquery('english', ${this.textQuery})`,
      );
    }

    this.appendLocation();

    if (criteria.dateFrom !== null) {
      this.clauses.push(`s.slot_date >= ${this.parameters.add(criteria.dateFrom, 'date')}`);
    }
    if (criteria.dateTo !== null) {
      this.clauses.push(`s.slot_date <= ${this.parameters.add(criteria.dateTo, 'date')}`);
    }

    if (criteria.timesOfDay !== null && criteria.timesOfDay.length > 0) {
      const times = criteria.timesOfDay.map((time) => {
        switch (time) {
          case 'MORNING':
            return `s.start_time < time '12:00'`;
          case 'AFTERNOON':
            return `(s.start_time >= time '12:00' and s.start_time < time '17:00')`;
          case 'EVENING':
            return `s.start_time >= time '17:00'`;
          case 'FULL_DAY':
            // A full day is about length, not start time.
            return `(s.end_time - s.start_time) >= interval '6 hours'`;
        }
      });
      this.clauses.push(`(${times.join(' or ')})`);
    }

    if (criteria.minDurationMinutes !== null) {
      this.clauses.push(
        `extract(epoch from (s.end_time - s.start_time)) / 60 >= ${this.parameters.add(criteria.minDurationMinutes, 'int')}`,
      );
    }
    if (criteria.maxDurationMinutes !== null) {
      this.clauses.push(
        `extract(epoch from (s.end_time - s.start_time)) / 60 <= ${this.parameters.add(criteria.maxDurationMinutes, 'int')}`,
      );
    }

    if (criteria.groupSize !== null) {
      // A team of three must not be shown an opportunity that only takes one person.
      const size = this.parameters.add(criteria.groupSize, 'int');
      this.clauses.push(`o.min_group_size <= ${size}`, `o.max_group_size >= ${size}`);
    }

    if (criteria.activityTypeIds !== null && criteria.activityTypeIds.length > 0) {
      this.clauses.push(
        `exists (select 1 from opportunity_activity_type oat where oat.opportunity_id = o.id and oat.activity_type_id = any(${this.parameters.add(criteria.activityTypeIds, 'uuid[]')}))`,
      );
    }
    if (criteria.causeTypeIds !== null && criteria.causeTypeIds.length > 0) {
      this.clauses.push(
        `exists (select 1 from opportunity_cause_type oct where oct.opportunity_id = o.id and oct.cause_type_id = any(${this.parameters.add(criteria.causeTypeIds, 'uuid[]')}))`,
      );
    }
    if (criteria.environments !== null && criteria.environments.length > 0) {
      this.clauses.push(`o.environment = any(${this.parameters.add(criteria.environments, 'text[]')})`);
    }
    if (criteria.physicalLevels !== null && criteria.physicalLevels.length > 0) {
      this.clauses.push(`o.physical_level_code = any(${this.parameters.add(criteria.physicalLevels, 'text[]')})`);
    }

    if (criteria.costs !== null && criteria.costs.length > 0) {
      const costTypes: string[] = [];
      for (const cost of criteria.costs) {
        if (cost === 'FREE') costTypes.push('FREE');
        else if (cost === 'OPTIONAL_DONATION') costTypes.push('OPTIONAL_DONATION');
        // "Paid" covers every cost type that means money changes hands.
        else costTypes.push('PER_PERSON', 'PER_GROUP', 'OTHER');
      }
      this.clauses.push(`o.cost_type = any(${this.parameters.add(costTypes, 'text[]')})`);
    }

    this.flag('corporate_friendly', criteria.corporateFriendly);
    this.flag('wheelchair_accessible', criteria.wheelchairAccessible);
    this.flag('dbs_required', criteria.dbsRequired);
    this.flag('training_required', criteria.trainingRequired);
    this.flag('parking_available', criteria.parking);
    this.flag('public_transport_nearby', criteria.publicTransport);
    if (criteria.maxMinimumAge !== null) {
      // "I am 16" means: show me anything whose minimum age is 16 or lower.
      this.clauses.push(`o.minimum_age <= ${this.parameters.add(criteria.maxMinimumAge, 'int')}`);
    }

    const skills = (criteria.skills ?? []).map((skill) => skill.toLowerCase().trim()).filter((skill) => skill !== '');
    if (skills.length > 0) {
      this.clauses.push(
        `exists (select 1 from opportunity_skill osk where osk.opportunity_id = o.id and lower(osk.skill) = any(${this.parameters.add(skills, 'text[]')}))`,
      );
    }

    if (criteria.hasSpaces === true) {
      const required = criteria.groupSize ?? 1;
      this.clauses.push(`${REMAINING_CAPACITY} >= ${this.parameters.add(required, 'int')}`);
    }
    if (criteria.noticeCompatible === true) {
      // The organisation needs this many days' warning, so anything sooner is not actually
      // bookable today.
      this.clauses.push(`(s.slot_date - ${today}) >= o.min_notice_days`);
    }
    if (this.organisationId !== null) {
      this.clauses.push(`o.organisation_id = ${this.parameters.add(this.organisationId, 'uuid')}`);
    }
  }

  private flag(column: string, value: boolean | null): void {
    if (value !== null) {
      this.clauses.push(`o.${column} = ${this.parameters.add(value, 'boolean')}`);
    }
  }

  private appendLocation(): void {
    const { criteria } = this;
    if (criteria.remote === true) {
      this.clauses.push('o.remote = true');
      return;
    }
    if (criteria.remote === false) {
      this.clauses.push('o.remote = false');
    }
    if (criteria.viewport !== null) {
      // "Search this area" is a plain indexed range comparison on the viewport.
      const box = criteria.viewport;
      this.clauses.push(
        'o.remote = false',
        `o.latitude between ${this.parameters.add(box.minLatitude, 'float8')} and ${this.parameters.add(box.maxLatitude, 'float8')}`,
        `o.longitude between ${this.parameters.add(box.minLongitude, 'float8')} and ${this.parameters.add(box.maxLongitude, 'float8')}`,
      );
      return;
    }
    if (!this.useDistance) {
      return;
    }
    const lat = criteria.latitude!;
    const lng = criteria.longitude!;
    const radius = criteria.radiusKm ?? 25;
    const box = boundingBox(lat, lng, radius);
    this.centreLat = this.parameters.add(lat, 'float8');
    this.centreLng = this.parameters.add(lng, 'float8');
    // The bounding box is an indexed pre-filter; the exact Haversine distance then trims
    // the corners. A remote opportunity has no location, so it is never excluded by
    // distance unless the caller asked to exclude remote entirely.
    this.clauses.push(
      `(o.remote = true or (o.latitude between ${this.parameters.add(box.minLatitude, 'float8')} and ${this.parameters.add(box.maxLatitude, 'float8')} ` +
        `and o.longitude between ${this.parameters.add(box.minLongitude, 'float8')} and ${this.parameters.add(box.maxLongitude, 'float8')} ` +
        `and ${this.distanceKm()} <= ${this.parameters.add(radius, 'float8')}))`,
    );
  }
}
