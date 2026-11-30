import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { findById, insert, query, queryOne, update } from '../../src/db/db.js';
import type {
  BookingStatus,
  CostType,
  EnvironmentType,
  ModerationStatus,
  OrganisationRole,
  OrganisationStatus,
} from '../../src/domain/enums.js';
import type {
  AppUserRow,
  AvailabilityPostRow,
  BookingRow,
  OpportunityRow,
  OpportunitySlotRow,
  OrganisationMemberRow,
  OrganisationRow,
} from '../../src/domain/rows.js';
import type { UploadedFile } from '../../src/http/multipart.js';
import { encodePassword } from '../../src/security/passwordEncoder.js';
import { today } from '../../src/support/clock.js';
import { plusDays, type LocalDate } from '../../src/support/time.js';

/** Tunable attributes of a fixture opportunity; sensible defaults for everything. */
export interface OpportunityOptions {
  summary: string | null;
  description: string | null;
  moderationStatus: ModerationStatus;
  environment: EnvironmentType;
  physicalLevelCode: string;
  costType: CostType;
  costAmount: number | null;
  minGroupSize: number;
  maxGroupSize: number;
  minNoticeDays: number;
  minimumAge: number;
  corporateFriendly: boolean;
  wheelchairAccessible: boolean;
  dbsRequired: boolean;
  latitude: number;
  longitude: number;
  city: string;
  activityTypeCode: string | null;
  causeTypeCode: string | null;
}

export function defaultOptions(overrides: Partial<OpportunityOptions> = {}): OpportunityOptions {
  return {
    summary: null,
    description: null,
    moderationStatus: 'APPROVED',
    environment: 'OUTDOOR',
    physicalLevelCode: 'MODERATE',
    costType: 'FREE',
    costAmount: null,
    minGroupSize: 1,
    maxGroupSize: 10,
    minNoticeDays: 0,
    minimumAge: 18,
    corporateFriendly: false,
    wheelchairAccessible: false,
    dbsRequired: false,
    latitude: 53.4808,
    longitude: -2.2426,
    city: 'Manchester',
    activityTypeCode: 'GARDENING',
    causeTypeCode: 'ENVIRONMENT',
    ...overrides,
  };
}

/** The date `days` from today in the application's time zone. */
export function daysFromToday(days: number): LocalDate {
  return plusDays(today(), days);
}

/**
 * Builds realistic fixtures for integration tests. Creating an opportunity that is
 * genuinely searchable takes a verified organisation, an approved listing, reference data
 * and at least one open future slot; doing that inline in every test would bury what each
 * test actually asserts.
 */
export class TestDataFactory {
  static readonly PASSWORD = 'CorrectHorse123!';
  private counter = 0;
  private passwordHash: Promise<string> | undefined;

  private hash(): Promise<string> {
    this.passwordHash ??= encodePassword(TestDataFactory.PASSWORD);
    return this.passwordHash;
  }

  async volunteer(email: string): Promise<AppUserRow> {
    const user = await insert<AppUserRow>('app_user', {
      email,
      displayName: email.split('@')[0],
      passwordHash: await this.hash(),
      status: 'ACTIVE',
      emailVerified: true,
    } as AppUserRow);
    await query(`insert into user_platform_role (user_id, role) values ($1, 'VOLUNTEER')`, [user.id]);
    await insert('volunteer_profile', { userId: user.id });
    await insert('user_notification_preference', { userId: user.id });
    return user;
  }

  async admin(email: string): Promise<AppUserRow> {
    const user = await this.volunteer(email);
    await query(`insert into user_platform_role (user_id, role) values ($1, 'PLATFORM_ADMIN')`, [user.id]);
    return user;
  }

  async organisation(
    name: string,
    status: OrganisationStatus,
    latitude: number,
    longitude: number,
    city: string,
  ): Promise<OrganisationRow> {
    return insert<OrganisationRow>('organisation', {
      name,
      slug: this.slug(name),
      description: 'Fixture organisation for tests.',
      organisationType: 'CHARITY',
      status,
      city,
      latitude,
      longitude,
      publicEmail: 'hello@example.org',
      verifiedAt: status === 'VERIFIED' ? new Date() : null,
    } as OrganisationRow);
  }

  async verifiedOrganisation(name: string): Promise<OrganisationRow> {
    return this.organisation(name, 'VERIFIED', 53.4808, -2.2426, 'Manchester');
  }

  async member(organisation: OrganisationRow, user: AppUserRow, role: OrganisationRole): Promise<OrganisationMemberRow> {
    await query(`insert into user_platform_role (user_id, role) values ($1, 'ORGANISATION') on conflict do nothing`, [user.id]);
    return insert<OrganisationMemberRow>('organisation_member', {
      organisationId: organisation.id,
      userId: user.id,
      orgRole: role,
      status: 'ACTIVE',
    } as OrganisationMemberRow);
  }

  /** A fully formed, publicly searchable opportunity. */
  async opportunity(organisation: OrganisationRow, title: string, options: OpportunityOptions = defaultOptions()): Promise<OpportunityRow> {
    const remote = options.environment === 'REMOTE';
    const summary = options.summary ?? `${title} summary`;
    const description = options.description ?? 'A practical volunteering session.';
    const activity = options.activityTypeCode
      ? await queryOne<{ id: string; label: string }>('select id, label from activity_type where code = $1 and active', [
          options.activityTypeCode,
        ])
      : undefined;
    const cause = options.causeTypeCode
      ? await queryOne<{ id: string; label: string }>('select id, label from cause_type where code = $1 and active', [
          options.causeTypeCode,
        ])
      : undefined;
    // Mirrors what the opportunity service maintains, so full-text search works in tests.
    const searchText = [title, summary, description, organisation.name, activity?.label, cause?.label]
      .filter((part) => part !== undefined)
      .join(' ')
      .trim();
    const approved = options.moderationStatus === 'APPROVED';
    const opportunity = await insert<OpportunityRow>('opportunity', {
      organisationId: organisation.id,
      title,
      summary,
      description,
      scheduleType: 'ONE_OFF',
      environment: options.environment,
      physicalLevelCode: options.physicalLevelCode,
      minimumAge: options.minimumAge,
      costType: options.costType,
      costAmount: options.costAmount,
      minGroupSize: options.minGroupSize,
      maxGroupSize: options.maxGroupSize,
      minNoticeDays: options.minNoticeDays,
      corporateFriendly: options.corporateFriendly,
      wheelchairAccessible: options.wheelchairAccessible,
      dbsRequired: options.dbsRequired,
      remote,
      city: options.city,
      moderationStatus: options.moderationStatus,
      latitude: remote ? null : options.latitude,
      longitude: remote ? null : options.longitude,
      publishedAt: approved ? new Date() : null,
      lastAvailabilityConfirmedAt: approved ? new Date() : null,
      searchText,
    } as OpportunityRow);
    if (activity) {
      await query('insert into opportunity_activity_type (opportunity_id, activity_type_id) values ($1, $2)', [
        opportunity.id,
        activity.id,
      ]);
    }
    if (cause) {
      await query('insert into opportunity_cause_type (opportunity_id, cause_type_id) values ($1, $2)', [
        opportunity.id,
        cause.id,
      ]);
    }
    return opportunity;
  }

  async approvedOpportunity(organisation: OrganisationRow, title: string): Promise<OpportunityRow> {
    return this.opportunity(organisation, title, defaultOptions());
  }

  async slot(opportunity: OpportunityRow, date: LocalDate, start: string, end: string, capacity: number): Promise<OpportunitySlotRow> {
    return insert<OpportunitySlotRow>('opportunity_slot', {
      opportunityId: opportunity.id,
      slotDate: date,
      startTime: start,
      endTime: end,
      capacity,
      status: 'OPEN',
      waitlistEnabled: true,
    } as OpportunitySlotRow);
  }

  /** An approved availability post, the thing an organisation's invitation answers. */
  async approvedAvailabilityPost(creator: AppUserRow): Promise<AvailabilityPostRow> {
    const post = await insert<AvailabilityPostRow>('availability_post', {
      creatorUserId: creator.id,
      postType: 'INDIVIDUAL',
      volunteerCount: 1,
      locationLabel: 'Manchester',
      postcodeArea: 'M1',
      latitude: 53.4808,
      longitude: -2.2426,
      travelRadiusKm: 30,
      availableFrom: daysFromToday(7),
      availableTo: daysFromToday(60),
      earliestStartTime: '09:00:00',
      latestFinishTime: '17:00:00',
      budgetPreference: 'FREE_ONLY',
      environmentPreference: 'ANY',
      physicalPreference: 'ANY',
      contactPreference: 'PLATFORM',
      introduction: 'Happy to help where I am needed.',
      expiresAt: daysFromToday(90),
      status: 'APPROVED',
    } as AvailabilityPostRow);
    for (const day of [1, 2, 3, 4, 5]) {
      await query('insert into availability_post_weekday (availability_post_id, weekday) values ($1, $2)', [post.id, day]);
    }
    return post;
  }

  async booking(
    opportunity: OpportunityRow,
    slot: OpportunitySlotRow,
    organiser: AppUserRow,
    partySize: number,
    status: BookingStatus,
  ): Promise<BookingRow> {
    this.counter += 1;
    return insert<BookingRow>('booking', {
      reference: `GD-TEST${this.counter}-${Math.random().toString(36).slice(2, 7)}`.slice(0, 24),
      opportunityId: opportunity.id,
      slotId: slot.id,
      organiserUserId: organiser.id,
      partySize,
      status,
      requestedAt: new Date(),
      acceptedAt: status === 'ACCEPTED' ? new Date() : null,
    } as BookingRow);
  }

  /** Re-reads a row, for assertions on what the database now holds. */
  async reload<T extends { id: string }>(table: string, row: T): Promise<T> {
    return (await findById<T>(table, row.id))!;
  }

  /** Writes changed columns of a row straight to the database. */
  async save<T extends Record<string, unknown>>(table: string, row: T): Promise<T> {
    return update(table, row);
  }

  private slug(name: string): string {
    this.counter += 1;
    return `${name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}-${this.counter}-${Math.random().toString(36).slice(2, 6)}`;
  }
}

/** A unique address, so fixtures from different tests never collide. */
export function unique(prefix: string): string {
  return `${prefix}-${randomUUID()}@example.com`;
}

/** A real PNG, so an upload passes the same content sniffing every upload does. */
export async function pngFile(name: string, size = 64): Promise<UploadedFile> {
  const content = await sharp({ create: { width: size, height: size, channels: 3, background: { r: 64, g: 64, b: 64 } } })
    .png()
    .toBuffer();
  return { originalFilename: `${name}.png`, content };
}
