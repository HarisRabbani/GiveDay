import { config } from '../config.js';
import { insert, query, queryOne, transaction } from '../db/db.js';
import type {
  AvailabilityPostStatus,
  BookingStatus,
  ModerationActionType,
  ModerationStatus,
  OrganisationStatus,
  ReportStatus,
  ReviewStatus,
} from '../domain/enums.js';
import type {
  AppUserRow,
  AvailabilityPostRow,
  BookingRow,
  OpportunityRow,
  OpportunitySlotRow,
  OrganisationRow,
} from '../domain/rows.js';
import { encodePassword } from '../security/passwordEncoder.js';
import { thumbnailKey } from '../service/mediaService.js';
import { mediaStorage } from '../storage/localMediaStorage.js';
import { now } from '../support/clock.js';
import { javaHashCode, JavaRandom, javaShuffle, roundHalfUp } from '../support/javaRandom.js';
import { getLogger } from '../support/log.js';
import { compareTimes, dateIn, plusDays, type LocalDate } from '../support/time.js';
import * as catalogue from './demoCatalogue.js';
import { generatePlaceholder } from './placeholderImageGenerator.js';

const log = getLogger('DemoDataGenerator');

/** Documented in the README. Local demo only - never production credentials. */
export const ADMIN_EMAIL = 'admin@giveday.local';
export const ADMIN_PASSWORD = 'DemoAdmin123!';
export const VOLUNTEER_EMAIL = 'volunteer@giveday.local';
export const VOLUNTEER_PASSWORD = 'DemoVolunteer123!';
export const ORGANISATION_EMAIL = 'organisation@giveday.local';
export const ORGANISATION_PASSWORD = 'DemoOrganisation123!';
export const GENERIC_PASSWORD = 'DemoPassword123!';

/**
 * How many completed sessions the headline demo volunteer is left able to review. More
 * than one on purpose: reviewing is once per booking, so a pool of one is consumed by the
 * first person or test that uses the feature.
 */
const DEMO_VOLUNTEER_REVIEWABLE = 4;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

function daysAgo(days: number): Date {
  return new Date(now().getTime() - days * DAY_MS);
}

type User = AppUserRow;
type Opportunity = OpportunityRow & { activityLabels: string[]; causeLabels: string[] };
type Slot = OpportunitySlotRow & { opportunity: Opportunity };
type Booking = BookingRow & { slot: Slot; organiser: User };

/**
 * Builds the demo dataset in a single transaction, with the `app_seed_run` marker written
 * inside it, so a partial failure rolls back completely and leaves no marker claiming
 * success. Dates are relative to the current clock, so the dataset stays useful whenever
 * the application is started, and a fixed random seed keeps generation reproducible.
 */
class DemoDataGenerator {
  private readonly random: JavaRandom;
  private readonly passwordHashes = new Map<string, Promise<string>>();
  private activityTypes = new Map<string, { id: string; label: string }>();
  private causeTypes = new Map<string, { id: string; label: string }>();
  /** Active members of each organisation, in the order they joined. */
  private readonly members = new Map<string, { user: User; role: 'ADMIN' | 'MEMBER' }[]>();

  constructor(seed: bigint) {
    this.random = new JavaRandom(seed);
  }

  async generate(): Promise<void> {
    const startedAt = Date.now();
    await this.loadReferenceData();
    log.info('Creating demo data...');

    const admin = await this.createDemoAdmin();
    const volunteers = await this.createVolunteers();
    const organisations = await this.createOrganisations();
    const organisationUsers = await this.createOrganisationUsers(organisations);

    const opportunities = await this.createOpportunities(organisations);
    const futureSlots: Slot[] = [];
    const pastSlots: Slot[] = [];
    await this.createSlots(opportunities, futureSlots, pastSlots);

    const bookings = await this.createBookings(futureSlots, pastSlots, volunteers);
    await this.createWaitlistEntries(futureSlots, volunteers);
    const posts = await this.createAvailabilityPosts(volunteers);
    await this.createInvitations(opportunities, posts, organisationUsers);
    await this.createConversationsAndMessages(bookings);
    await this.createReviews(bookings);
    await this.createFavourites(volunteers, opportunities, organisations);
    await this.createSavedSearches(volunteers);
    await this.createNotifications(volunteers);
    await this.createReports(volunteers, opportunities);
    await this.createModerationHistory(admin, organisations, opportunities, posts);

    const settings = config().demoData;
    await insert('app_seed_run', { seedId: settings.seedId, seedVersion: settings.seedVersion, completedAt: now() });

    log.info(
      'Demo data created in {}ms: {} organisations, {} opportunities, {} slots, {} bookings',
      Date.now() - startedAt,
      organisations.length,
      opportunities.length,
      futureSlots.length + pastSlots.length,
      bookings.length,
    );
    log.warn('Demo accounts (LOCAL DEVELOPMENT ONLY - never production credentials):');
    log.warn('  Administrator:  {} / {}', ADMIN_EMAIL, ADMIN_PASSWORD);
    log.warn('  Volunteer:      {} / {}', VOLUNTEER_EMAIL, VOLUNTEER_PASSWORD);
    log.warn('  Organisation:   {} / {}', ORGANISATION_EMAIL, ORGANISATION_PASSWORD);
    log.warn('  Every other generated account uses: {}', GENERIC_PASSWORD);
  }

  // ------------------------------------------------------------------ helpers

  private nextInt(bound: number): number {
    return this.random.nextInt(bound);
  }

  private pick<T>(values: T[]): T {
    return values[this.nextInt(values.length)];
  }

  /** Spreads demo points around a town centre so map pins do not stack exactly. */
  private jitter(base: number): number {
    const offset = (this.random.nextDouble() - 0.5) * 0.08;
    return roundHalfUp(base + offset, 6);
  }

  private personName(index: number): string {
    return `${catalogue.FIRST_NAMES[index % catalogue.FIRST_NAMES.length]} ${
      catalogue.LAST_NAMES[(index * 7) % catalogue.LAST_NAMES.length]
    }`;
  }

  private slugify(value: string): string {
    return value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  /** One hash per distinct demo password: every account using it shares a valid hash. */
  private hashOf(password: string): Promise<string> {
    let hash = this.passwordHashes.get(password);
    if (!hash) {
      hash = encodePassword(password);
      this.passwordHashes.set(password, hash);
    }
    return hash;
  }

  private async loadReferenceData(): Promise<void> {
    for (const row of await query<{ id: string; code: string; label: string }>('select id, code, label from activity_type')) {
      this.activityTypes.set(row.code, row);
    }
    for (const row of await query<{ id: string; code: string; label: string }>('select id, code, label from cause_type')) {
      this.causeTypes.set(row.code, row);
    }
    const levels = await query('select code from physical_level');
    if (this.activityTypes.size === 0 || this.causeTypes.size === 0 || levels.length === 0) {
      throw new Error('Reference data is missing. Migrations must run before demo data is created.');
    }
  }

  private async addRole(userId: string, role: string): Promise<void> {
    await query('insert into user_platform_role (user_id, role) values ($1, $2) on conflict do nothing', [userId, role]);
  }

  private async newUser(email: string, displayName: string, password: string): Promise<User> {
    const telephone = `07700 ${900000 + this.nextInt(99999)}`;
    const lastLoginAt = daysAgo(this.nextInt(30));
    const user = await insert<User>('app_user', {
      email,
      displayName,
      passwordHash: await this.hashOf(password),
      status: 'ACTIVE',
      emailVerified: true,
      telephone,
      lastLoginAt,
    } as User);
    await this.addRole(user.id, 'VOLUNTEER');
    await insert('user_notification_preference', { userId: user.id });
    // Registration always creates a profile row, so demo accounts get one too.
    await insert('volunteer_profile', { userId: user.id });
    return user;
  }

  // ------------------------------------------------------------------ users

  /**
   * The demo administrator. An account may already exist at this address - most obviously
   * when BOOTSTRAP_ADMIN_EMAIL names it - so it is adopted rather than inserted twice.
   */
  private async createDemoAdmin(): Promise<User> {
    let admin = await queryOne<User>('select * from app_user where lower(email) = lower($1)', [ADMIN_EMAIL]);
    if (!admin) {
      admin = await this.newUser(ADMIN_EMAIL, 'Demo Administrator', ADMIN_PASSWORD);
    }
    // Make sure the documented demo password works whichever component created it.
    await query(
      `update app_user set password_hash = $2, display_name = 'Demo Administrator', email_verified = true,
          status = 'ACTIVE', updated_at = $3 where id = $1`,
      [admin.id, await this.hashOf(ADMIN_PASSWORD), now()],
    );
    await this.addRole(admin.id, 'PLATFORM_ADMIN');
    await this.addRole(admin.id, 'VOLUNTEER');
    await query('insert into user_notification_preference (user_id, updated_at) values ($1, $2) on conflict do nothing', [
      admin.id,
      now(),
    ]);
    await query(
      'insert into volunteer_profile (user_id, created_at, updated_at) values ($1, $2, $2) on conflict do nothing',
      [admin.id, now()],
    );
    return admin;
  }

  private async createVolunteers(): Promise<User[]> {
    const volunteers: User[] = [];
    // The documented demo volunteer, so the README credentials always work.
    const headline = await this.newUser(VOLUNTEER_EMAIL, 'Demo Volunteer', VOLUNTEER_PASSWORD);
    await this.createProfile(headline, catalogue.TOWNS[1], true);
    volunteers.push(headline);
    for (let i = 0; i < 40; i++) {
      const user = await this.newUser(`volunteer${i + 1}@giveday.local`, this.personName(i), GENERIC_PASSWORD);
      const town = this.pick(catalogue.TOWNS);
      await this.createProfile(user, town, this.nextInt(10) < 6);
      volunteers.push(user);
    }
    return volunteers;
  }

  private async createProfile(user: User, town: catalogue.Town, discoverable: boolean): Promise<void> {
    const latitude = this.jitter(town.latitude);
    const longitude = this.jitter(town.longitude);
    const travelRadiusKm = 10 + this.nextInt(40);
    await query(
      `update volunteer_profile set home_town = $2, postcode_area = $3, latitude = $4, longitude = $5,
          travel_radius_km = $6, bio = $7, discoverable = $8, share_contact_with_verified = false,
          participate_in_reputation = true, updated_at = $9 where user_id = $1`,
      [
        user.id,
        town.name,
        town.postcodeArea,
        latitude,
        longitude,
        travelRadiusKm,
        'Happy to help with practical, outdoor work at weekends.',
        discoverable,
        now(),
      ],
    );
  }

  private async createOrganisations(): Promise<OrganisationRow[]> {
    const organisations: OrganisationRow[] = [];
    const names = catalogue.ORGANISATION_NAMES;
    for (let i = 0; i < names.length; i++) {
      const town = catalogue.TOWNS[i % catalogue.TOWNS.length];
      // Most are verified so the marketplace looks alive; a few sit in other states so the
      // admin queues and the "not yet verified" UI are demonstrable.
      let status: OrganisationStatus;
      if (i < 19) status = 'VERIFIED';
      else if (i < 22) status = 'PENDING_VERIFICATION';
      else if (i === 22) status = 'CHANGES_REQUESTED';
      else if (i === 23) status = 'DRAFT';
      else status = 'SUSPENDED';

      const slug = this.slugify(names[i]);
      const charityNumber = String(1000000 + this.nextInt(899999));
      const publicTelephone = `0${1000 + this.nextInt(8999)} ${100000 + this.nextInt(899999)}`;
      const addressLine1 = `${10 + this.nextInt(90)} Example Street`;
      const postcode = `${town.postcodeArea} ${1 + this.nextInt(9)}AA`;
      const latitude = this.jitter(town.latitude);
      const longitude = this.jitter(town.longitude);
      const values: Partial<OrganisationRow> = {
        name: names[i],
        slug,
        description:
          `We are a volunteer-led organisation working in and around ${town.name}. Our volunteers are the reason ` +
          'anything happens at all, and we try hard to make sessions welcoming, useful and clearly organised.',
        website: `https://example.org/${slug}`,
        organisationType: i % 5 === 0 ? 'COMMUNITY_GROUP' : 'CHARITY',
        charityNumber,
        publicEmail: `hello@${slug}.example.org`,
        publicTelephone,
        showPublicEmail: true,
        showPublicTelephone: i % 3 === 0,
        addressLine1,
        city: town.name,
        postcode,
        latitude,
        longitude,
        status,
      };
      if (status === 'VERIFIED') {
        values.verificationSubmittedAt = daysAgo(90);
        values.verifiedAt = daysAgo(85);
        values.lastConfirmedAt = daysAgo(20);
      } else if (status === 'PENDING_VERIFICATION') {
        values.verificationSubmittedAt = daysAgo(2 + this.nextInt(8));
      } else if (status === 'CHANGES_REQUESTED') {
        values.verificationSubmittedAt = daysAgo(12);
        values.verificationNotes = 'Please add a charity registration number and a contact telephone number.';
      }
      const organisation = await insert<OrganisationRow>('organisation', values as OrganisationRow);
      const logo = await this.storeImage(organisation.name, `logo-${organisation.slug}`, 400, 400, 'APPROVED');
      await query('update organisation set logo_media_id = $2 where id = $1', [organisation.id, logo]);
      organisation.logoMediaId = logo;
      organisations.push(organisation);
    }
    return organisations;
  }

  private async addMember(organisation: OrganisationRow, user: User, role: 'ADMIN' | 'MEMBER'): Promise<void> {
    await insert('organisation_member', { organisationId: organisation.id, userId: user.id, orgRole: role, status: 'ACTIVE' });
    const list = this.members.get(organisation.id) ?? [];
    list.push({ user, role });
    this.members.set(organisation.id, list);
  }

  private async createOrganisationUsers(organisations: OrganisationRow[]): Promise<User[]> {
    const staff: User[] = [];
    // The documented demo organisation admin belongs to the first verified organisation.
    const headline = await this.newUser(ORGANISATION_EMAIL, 'Demo Organisation Admin', ORGANISATION_PASSWORD);
    await this.addRole(headline.id, 'ORGANISATION');
    await this.addMember(organisations[0], headline, 'ADMIN');
    staff.push(headline);
    for (let i = 0; i < 40; i++) {
      const organisation = organisations[i % organisations.length];
      const user = await this.newUser(`orguser${i + 1}@giveday.local`, this.personName(i + 40), GENERIC_PASSWORD);
      await this.addRole(user.id, 'ORGANISATION');
      await this.addMember(organisation, user, i % 3 === 0 ? 'ADMIN' : 'MEMBER');
      staff.push(user);
    }
    // Guarantee every organisation has at least one administrator.
    for (const organisation of organisations) {
      const admins = (this.members.get(organisation.id) ?? []).filter((member) => member.role === 'ADMIN').length;
      if (admins === 0) {
        const name = this.personName(this.nextInt(40));
        const user = await this.newUser(`orgadmin-${organisation.slug}@giveday.local`, name, GENERIC_PASSWORD);
        await this.addRole(user.id, 'ORGANISATION');
        await this.addMember(organisation, user, 'ADMIN');
        staff.push(user);
      }
    }
    return staff;
  }

  // ------------------------------------------------------------------ opportunities

  private async createOpportunities(organisations: OrganisationRow[]): Promise<Opportunity[]> {
    const verified = organisations.filter((organisation) => organisation.status === 'VERIFIED');
    const opportunities: Opportunity[] = [];
    const total = 78;
    for (let i = 0; i < total; i++) {
      const template = catalogue.TEMPLATES[i % catalogue.TEMPLATES.length];
      const organisation = verified[i % verified.length];
      const town = catalogue.TOWNS[i % catalogue.TOWNS.length];
      // A spread of moderation states so every queue and every UI state is demonstrable.
      let status: ModerationStatus;
      if (i < 60) status = 'APPROVED';
      else if (i < 68) status = 'PENDING_APPROVAL';
      else if (i < 71) status = 'DRAFT';
      else if (i < 73) status = 'CHANGES_REQUESTED';
      else if (i < 75) status = 'NEEDS_RECONFIRMATION';
      else if (i < 77) status = 'REJECTED';
      else status = 'ARCHIVED';

      const values: Partial<OpportunityRow> = {
        organisationId: organisation.id,
        title: `${template.title} in ${town.name}`,
        summary: template.summary,
        description: template.description,
        whatYouWillDo: template.whatYouWillDo,
        impactDescription: template.impact,
        scheduleType: i % 3 === 0 ? 'RECURRING' : 'ONE_OFF',
        environment: template.environment as OpportunityRow['environment'],
        physicalLevelCode: template.physicalLevel,
        corporateFriendly: template.corporateFriendly,
        wheelchairAccessible: template.wheelchairAccessible,
        minimumAge: template.activityCode === 'MENTORING' ? 21 : 16 + (i % 3),
        under18WithAdult: i % 4 === 0,
        dbsRequired: template.activityCode === 'MENTORING' || template.activityCode === 'BEFRIENDING',
        trainingRequired: i % 5 === 0,
        trainingDetails: i % 5 === 0 ? 'A 30 minute induction on arrival covers everything you need.' : null,
        equipmentProvided: 'Gloves, tools and hi-vis are provided.',
        whatToBring: 'Sturdy shoes, a water bottle, and clothes you do not mind getting dirty.',
        whatWeProvide: 'Tools, safety equipment and a full briefing.',
        refreshmentsInfo:
          i % 2 === 0
            ? 'Tea, coffee and biscuits throughout. Bring your own lunch.'
            : 'A hot lunch is provided for everyone volunteering on the day.',
        toiletsInfo: template.environment === 'OUTDOOR' ? 'Portable toilets on site.' : 'Accessible toilets in the building.',
        accessibilityInfo: template.wheelchairAccessible
          ? 'The site is step-free throughout and there are seated tasks available.'
          : 'The ground is uneven in places, so parts of the site are difficult to reach.',
        parkingAvailable: i % 3 !== 0,
        parkingInfo: i % 3 !== 0 ? 'Free parking on site for up to fifteen cars.' : 'No parking on site.',
        publicTransportNearby: true,
        publicTransportInfo: 'A ten minute walk from the nearest station.',
        weatherDependent: template.environment === 'OUTDOOR',
        expensesCovered: i % 4 === 0,
        expensesInfo: i % 4 === 0 ? 'Reasonable travel expenses reimbursed on production of a receipt.' : null,
      };
      // A mix of cost types, mostly free.
      if (i % 11 === 0) {
        Object.assign(values, {
          costType: 'PER_PERSON',
          costAmount: 8.0,
          costDescription: 'Covers materials and refreshments for the day.',
        });
      } else if (i % 7 === 0) {
        Object.assign(values, { costType: 'OPTIONAL_DONATION', costDescription: 'A donation is welcome but entirely optional.' });
      } else {
        values.costType = 'FREE';
      }
      values.minGroupSize = template.minGroup;
      values.maxGroupSize = template.maxGroup;
      values.minNoticeDays = i % 4;
      values.contactViaPlatform = true;
      values.venueName = `${town.name} ${i % 2 === 0 ? 'Community Hub' : 'Volunteer Centre'}`;
      values.addressLine1 = `${10 + this.nextInt(90)} Example Road`;
      values.city = town.name;
      values.postcode = `${town.postcodeArea} ${1 + this.nextInt(9)}BB`;

      const remote = template.environment === 'REMOTE';
      values.remote = remote;
      if (remote) {
        Object.assign(values, { latitude: null, longitude: null, venueName: null, addressLine1: null });
      } else {
        values.latitude = this.jitter(town.latitude);
        values.longitude = this.jitter(town.longitude);
      }

      const activityLabels: string[] = [];
      const causeLabels: string[] = [];
      const activityIds: string[] = [];
      const causeIds: string[] = [];
      const activity = this.activityTypes.get(template.activityCode);
      const cause = this.causeTypes.get(template.causeCode);
      if (activity) {
        activityIds.push(activity.id);
        activityLabels.push(activity.label);
      }
      if (cause) {
        causeIds.push(cause.id);
        causeLabels.push(cause.label);
      }
      // A second activity on some listings, so multi-select filtering is demonstrable.
      if (i % 3 === 0) {
        const extra = this.activityTypes.get('EVENTS');
        if (extra && !activityIds.includes(extra.id)) {
          activityIds.push(extra.id);
          activityLabels.push(extra.label);
        }
      }

      values.moderationStatus = status;
      if (status === 'APPROVED') {
        values.submittedAt = daysAgo(40);
        values.publishedAt = daysAgo(38);
        values.lastAvailabilityConfirmedAt = daysAgo(this.nextInt(60));
      } else if (status === 'PENDING_APPROVAL') {
        values.submittedAt = daysAgo(1 + this.nextInt(6));
      } else if (status === 'NEEDS_RECONFIRMATION') {
        values.publishedAt = daysAgo(200);
        values.lastAvailabilityConfirmedAt = daysAgo(120);
      } else if (status === 'CHANGES_REQUESTED') {
        values.submittedAt = daysAgo(9);
        values.moderationReason = 'Please clarify the minimum age and add parking details.';
      } else if (status === 'REJECTED') {
        values.submittedAt = daysAgo(20);
        values.moderationReason = 'This duplicates an existing listing from the same organisation.';
      } else if (status === 'ARCHIVED') {
        values.publishedAt = daysAgo(300);
        values.archivedAt = daysAgo(30);
      }
      values.searchText = [
        values.title,
        values.summary,
        values.description,
        organisation.name,
        ...(values.city ? [values.city] : []),
        ...activityLabels,
        ...causeLabels,
      ]
        .join(' ')
        .trim();

      const row = await insert<OpportunityRow>('opportunity', values as OpportunityRow);
      for (const id of activityIds) {
        await query('insert into opportunity_activity_type (opportunity_id, activity_type_id) values ($1, $2)', [row.id, id]);
      }
      for (const id of causeIds) {
        await query('insert into opportunity_cause_type (opportunity_id, cause_type_id) values ($1, $2)', [row.id, id]);
      }
      const opportunity: Opportunity = { ...row, activityLabels, causeLabels };
      await this.addSkills(opportunity, template);
      await this.attachOpportunityImage(opportunity);
      opportunities.push(opportunity);
    }
    return opportunities;
  }

  private async addSkills(opportunity: Opportunity, template: catalogue.OpportunityTemplate): Promise<void> {
    const required =
      template.activityCode === 'PROFESSIONAL_SKILLS'
        ? ['Professional qualification']
        : template.activityCode === 'DIGITAL_TECHNOLOGY'
          ? ['Patience with beginners']
          : template.activityCode === 'MENTORING'
            ? ['Active listening']
            : [];
    const optional =
      template.activityCode === 'GARDENING' || template.activityCode === 'CONSERVATION'
        ? ['Gardening experience']
        : template.activityCode === 'DIY'
          ? ['Bike maintenance', 'General DIY']
          : template.activityCode === 'FOOD_DISTRIBUTION'
            ? ['Food hygiene certificate']
            : ['Teamwork'];
    for (const skill of required) {
      await insert('opportunity_skill', { opportunityId: opportunity.id, skill, required: true });
    }
    for (const skill of optional) {
      await insert('opportunity_skill', { opportunityId: opportunity.id, skill, required: false });
    }
  }

  /**
   * Future dates spread from tomorrow out to two months, plus some past dates so completed
   * bookings, history and reviews have something to hang on.
   */
  private async createSlots(opportunities: Opportunity[], futureSlots: Slot[], pastSlots: Slot[]): Promise<void> {
    const today = dateIn(now());
    const futureOffsets = [1, 3, 7, 10, 14, 21, 30, 45, 60];
    for (const opportunity of opportunities) {
      if (opportunity.moderationStatus === 'ARCHIVED') {
        continue;
      }
      const taken = new Set<string>();
      const count = 3 + this.nextInt(4);
      for (let i = 0; i < count; i++) {
        const offset = futureOffsets[(i + opportunity.title.length) % futureOffsets.length];
        const date = plusDays(today, offset + this.nextInt(3));
        const startHour = 9 + this.nextInt(3) * 3;
        let endHour = startHour + 3 + this.nextInt(4);
        if (endHour > 21) {
          endHour = 21;
        }
        const start = `${String(startHour).padStart(2, '0')}:00:00`;
        const end = `${String(endHour).padStart(2, '0')}:00:00`;
        if (compareTimes(end, start) <= 0) {
          continue;
        }
        const key = `${date}|${start}|${end}`;
        if (taken.has(key)) {
          continue;
        }
        taken.add(key);
        futureSlots.push(await this.saveSlot(opportunity, date, start, end, 4 + this.nextInt(16)));
      }
      // Past dates only for approved listings, so history looks coherent.
      if (opportunity.moderationStatus === 'APPROVED' && this.nextInt(10) < 6) {
        const past = plusDays(today, -(7 + this.nextInt(60)));
        const key = `${past}|10:00:00|15:00:00`;
        if (!taken.has(key)) {
          taken.add(key);
          pastSlots.push(await this.saveSlot(opportunity, past, '10:00:00', '15:00:00', 8 + this.nextInt(8)));
        }
      }
    }
  }

  private async saveSlot(opportunity: Opportunity, date: LocalDate, start: string, end: string, capacity: number): Promise<Slot> {
    const row = await insert<OpportunitySlotRow>('opportunity_slot', {
      opportunityId: opportunity.id,
      slotDate: date,
      startTime: start,
      endTime: end,
      capacity,
      status: 'OPEN',
      waitlistEnabled: true,
    } as OpportunitySlotRow);
    return { ...row, opportunity };
  }

  // ------------------------------------------------------------------ bookings

  private clampParty(slot: Slot, requested: number): number {
    let party = Math.max(slot.opportunity.minGroupSize, requested);
    party = Math.min(party, slot.opportunity.maxGroupSize);
    return Math.max(1, Math.min(party, slot.capacity));
  }

  private async createBookings(futureSlots: Slot[], pastSlots: Slot[], volunteers: User[]): Promise<Booking[]> {
    const bookings: Booking[] = [];
    const headline = volunteers[0];
    // Future bookings across the live statuses.
    const bookableFuture = futureSlots.filter((slot) => slot.opportunity.moderationStatus === 'APPROVED');
    for (let i = 0; i < Math.min(34, bookableFuture.length); i++) {
      const slot = bookableFuture[i];
      const organiser = i < 4 ? headline : this.pick(volunteers);
      const partySize = this.clampParty(slot, 1 + this.nextInt(4));
      let status: BookingStatus;
      if (i % 5 === 0) status = 'REQUESTED';
      else if (i % 5 === 1 || i % 5 === 2) status = 'ACCEPTED';
      else if (i % 5 === 3) status = 'DECLINED';
      else status = 'WITHDRAWN';
      bookings.push(await this.saveBooking(slot, organiser, partySize, status, i));
    }

    // Past bookings: completed, plus a cancellation and a no-show for variety. A past session
    // had a team on it, not one person, so several bookings per slot keeps the history,
    // reviews and reputation screens realistic.
    let reference = 100;
    for (let i = 0; i < pastSlots.length; i++) {
      const slot = pastSlots[i];
      const attendees = 2 + this.nextInt(3);
      let remaining = slot.capacity;
      // Distinct volunteers per slot: the same person cannot attend twice.
      const candidates = [...volunteers];
      javaShuffle(candidates, this.random);
      if (i < 3) {
        // The headline demo volunteer keeps a visible history of their own.
        candidates.splice(candidates.indexOf(headline), 1);
        candidates.unshift(headline);
      }
      for (let seat = 0; seat < attendees && seat < candidates.length; seat++) {
        const partySize = this.clampParty(slot, 1 + this.nextInt(3));
        if (partySize > remaining) {
          break;
        }
        remaining -= partySize;
        let status: BookingStatus;
        if (reference % 11 === 6) status = 'CANCELLED';
        else if (reference % 11 === 7) status = 'NO_SHOW';
        else status = 'COMPLETED';
        bookings.push(await this.saveBooking(slot, candidates[seat], partySize, status, reference++));
      }
    }
    return bookings;
  }

  private async saveBooking(slot: Slot, organiser: User, partySize: number, status: BookingStatus, index: number): Promise<Booking> {
    const values: Partial<BookingRow> = {
      reference: `GD-${String(100000 + index).padStart(6, '0')}`,
      opportunityId: slot.opportunity.id,
      slotId: slot.id,
      organiserUserId: organiser.id,
      partySize,
      status,
      requestedAt: daysAgo(10 + this.nextInt(20)),
    };
    if (partySize > 1 && this.nextInt(10) < 6) {
      values.companyName = this.pick(catalogue.COMPANY_NAMES);
      values.teamName = this.pick(catalogue.TEAM_NAMES);
    }
    values.volunteerMessage = this.pick(catalogue.VOLUNTEER_MESSAGES);
    switch (status) {
      case 'ACCEPTED':
        values.acceptedAt = daysAgo(8);
        values.organisationResponse = this.pick(catalogue.ORGANISATION_REPLIES);
        break;
      case 'DECLINED':
        values.declinedAt = daysAgo(7);
        values.organisationResponse = 'Sorry, this date is already full. We have other dates coming up shortly.';
        break;
      case 'WITHDRAWN':
        values.withdrawnAt = daysAgo(6);
        break;
      case 'CANCELLED':
        values.acceptedAt = daysAgo(20);
        values.cancelledAt = daysAgo(4);
        values.cancellationReason = 'The session was called off because of flooding on site.';
        break;
      case 'COMPLETED':
        values.acceptedAt = daysAgo(25);
        values.organisationResponse = this.pick(catalogue.ORGANISATION_REPLIES);
        values.completedAt = daysAgo(2);
        break;
      case 'NO_SHOW':
        values.acceptedAt = daysAgo(25);
        values.completedAt = daysAgo(2);
        break;
      default:
        // REQUESTED needs nothing beyond requestedAt.
        break;
    }
    const row = await insert<BookingRow>('booking', values as BookingRow);
    return { ...row, slot, organiser };
  }

  private async createWaitlistEntries(futureSlots: Slot[], volunteers: User[]): Promise<void> {
    let created = 0;
    const taken = new Set<string>();
    for (const slot of futureSlots) {
      if (created >= 8) {
        break;
      }
      if (slot.opportunity.moderationStatus !== 'APPROVED') {
        continue;
      }
      if (this.nextInt(10) < 8) {
        continue;
      }
      const user = this.pick(volunteers);
      const key = `${slot.id}|${user.id}`;
      if (taken.has(key)) {
        continue;
      }
      taken.add(key);
      await insert('waitlist_entry', { slotId: slot.id, userId: user.id, partySize: 1 + this.nextInt(3), status: 'WAITING' });
      created++;
    }
  }

  // ------------------------------------------------------------------ reverse marketplace

  private async createAvailabilityPosts(volunteers: User[]): Promise<AvailabilityPostRow[]> {
    const posts: AvailabilityPostRow[] = [];
    const today = dateIn(now());
    const activityCodes = ['GARDENING', 'ENVIRONMENTAL_CLEANUP', 'FOOD_BANK', 'CONSERVATION', 'LOGISTICS'];
    const causeCodes = ['ENVIRONMENT', 'FOOD_INSECURITY', 'HOMELESSNESS', 'COMMUNITY', 'ANIMALS'];
    for (let i = 0; i < 20; i++) {
      const creator = i === 0 ? volunteers[0] : this.pick(volunteers);
      const town = this.pick(catalogue.TOWNS);
      const team = i % 3 !== 0;
      const values: Partial<AvailabilityPostRow> = {
        creatorUserId: creator.id,
        postType: team ? 'TEAM' : 'INDIVIDUAL',
        volunteerCount: team ? 3 + this.nextInt(10) : 1,
      };
      if (team) {
        values.companyName = this.pick(catalogue.COMPANY_NAMES);
        values.teamName = this.pick(catalogue.TEAM_NAMES);
      }
      values.locationLabel = town.name;
      values.postcodeArea = town.postcodeArea;
      values.latitude = this.jitter(town.latitude);
      values.longitude = this.jitter(town.longitude);
      values.travelRadiusKm = 10 + this.nextInt(40);
      values.availableFrom = plusDays(today, 3 + this.nextInt(20));
      values.availableTo = plusDays(today, 40 + this.nextInt(60));
      values.earliestStartTime = '09:00:00';
      values.latestFinishTime = '17:30:00';
      values.transportNotes = this.random.nextBoolean() ? 'We can drive and have space for tools.' : 'We would travel by train.';
      values.budgetPreference = i % 4 === 0 ? 'WILLING_TO_PAY' : 'FREE_ONLY';
      values.environmentPreference = i % 3 === 0 ? 'OUTDOOR' : 'ANY';
      values.physicalPreference = i % 5 === 0 ? 'LIGHT' : 'ANY';
      values.introduction = this.pick(catalogue.AVAILABILITY_INTROS);
      values.contactPreference = 'PLATFORM';
      values.expiresAt = plusDays(today, 60 + this.nextInt(60));
      let status: AvailabilityPostStatus;
      if (i < 14) {
        status = 'APPROVED';
        values.submittedAt = daysAgo(10);
        values.approvedAt = daysAgo(9);
      } else if (i < 18) {
        status = 'PENDING_APPROVAL';
        values.submittedAt = daysAgo(1 + this.nextInt(4));
      } else if (i === 18) {
        status = 'DRAFT';
      } else {
        status = 'EXPIRED';
        values.expiresAt = plusDays(today, -5);
      }
      values.status = status;
      const post = await insert<AvailabilityPostRow>('availability_post', values as AvailabilityPostRow);
      // Weekdays: most teams are available Monday to Friday.
      for (let day = 1; day <= (team ? 5 : 7); day++) {
        await query('insert into availability_post_weekday (availability_post_id, weekday) values ($1, $2)', [post.id, day]);
      }
      const activity = this.activityTypes.get(activityCodes[i % 5]);
      if (activity) {
        await query('insert into availability_post_activity_type (availability_post_id, activity_type_id) values ($1, $2)', [
          post.id,
          activity.id,
        ]);
      }
      const cause = this.causeTypes.get(causeCodes[i % 5]);
      if (cause) {
        await query('insert into availability_post_cause_type (availability_post_id, cause_type_id) values ($1, $2)', [
          post.id,
          cause.id,
        ]);
      }
      posts.push(post);
    }
    return posts;
  }

  private async createInvitations(opportunities: Opportunity[], posts: AvailabilityPostRow[], organisationUsers: User[]): Promise<void> {
    const approved = posts.filter((post) => post.status === 'APPROVED');
    const approvedOpportunities = opportunities.filter((opportunity) => opportunity.moderationStatus === 'APPROVED');
    if (approved.length === 0 || approvedOpportunities.length === 0) {
      return;
    }
    for (let i = 0; i < 9; i++) {
      const post = approved[i % approved.length];
      const opportunity = approvedOpportunities[i % approvedOpportunities.length];
      const members = this.members.get(opportunity.organisationId) ?? [];
      const inviter =
        organisationUsers.find((user) => members.some((member) => member.user.id === user.id)) ?? organisationUsers[0];
      const values: Record<string, unknown> = {
        organisationId: opportunity.organisationId,
        opportunityId: opportunity.id,
        availabilityPostId: post.id,
        invitedByUserId: inviter.id,
        recipientUserId: post.creatorUserId,
        message: `We saw your availability post and think ${opportunity.title} would suit your group well. Would you like to join us?`,
        expiresAt: new Date(now().getTime() + config().invitations.defaultTtlDays * DAY_MS),
      };
      if (i % 4 === 0) {
        values.status = 'ACCEPTED';
        values.respondedAt = daysAgo(2);
      } else if (i % 4 === 1) {
        values.status = 'DECLINED';
        values.respondedAt = daysAgo(1);
      } else {
        values.status = 'PENDING';
      }
      await insert('invitation', values);
    }
  }

  // ------------------------------------------------------------------ messaging

  private async createConversationsAndMessages(bookings: Booking[]): Promise<void> {
    const withConversations = bookings.filter((booking) => booking.status === 'ACCEPTED' || booking.status === 'COMPLETED').slice(0, 14);
    for (const booking of withConversations) {
      const opportunity = booking.slot.opportunity;
      const conversation = (await insert('conversation', {
        subject: opportunity.title,
        organisationId: opportunity.organisationId,
        opportunityId: opportunity.id,
        bookingId: booking.id,
      })) as unknown as { id: string };
      await this.addParticipant(conversation.id, booking.organiser.id, null);
      const staff = this.members.get(opportunity.organisationId) ?? [];
      const staffMember = staff.length === 0 ? null : staff[0].user;
      if (staffMember) {
        await this.addParticipant(conversation.id, staffMember.id, opportunity.organisationId);
      }
      const base = daysAgo(6);
      let last = await this.saveMessage(conversation.id, booking.organiser.id, this.pick(catalogue.VOLUNTEER_MESSAGES), base);
      if (staffMember) {
        last = await this.saveMessage(
          conversation.id,
          staffMember.id,
          this.pick(catalogue.ORGANISATION_REPLIES),
          new Date(base.getTime() + 4 * HOUR_MS),
        );
        if (this.random.nextBoolean()) {
          last = await this.saveMessage(
            conversation.id,
            booking.organiser.id,
            'That is great, thank you. See you on the day.',
            new Date(base.getTime() + 6 * HOUR_MS),
          );
        }
      }
      await query('update conversation set last_message_at = $2 where id = $1', [conversation.id, last]);
    }
  }

  private async addParticipant(conversationId: string, userId: string, organisationId: string | null): Promise<void> {
    await insert('conversation_participant', { conversationId, userId, organisationId, joinedAt: daysAgo(6) });
  }

  private async saveMessage(conversationId: string, senderUserId: string, body: string, at: Date): Promise<Date> {
    await insert('message', { conversationId, senderUserId, body, createdAt: at });
    return at;
  }

  // ------------------------------------------------------------------ reviews

  private async createReviews(bookings: Booking[]): Promise<void> {
    const completed = bookings.filter((booking) => booking.status === 'COMPLETED');
    const organisationTotals = new Map<string, [number, number]>();
    const opportunityTotals = new Map<string, [number, number]>();
    // Reserved unreviewed sessions for the headline demo volunteer, so the "leave a review"
    // screen is populated for the account the README tells a reviewer to sign in as.
    let reservedForDemoVolunteer = 0;
    for (let i = 0; i < completed.length; i++) {
      const booking = completed[i];
      const opportunity = booking.slot.opportunity;
      // Some completed sessions are deliberately left unreviewed, or the "leave a review"
      // screen would always be empty.
      const isDemoVolunteer = booking.organiser.email === VOLUNTEER_EMAIL;
      if (i % 4 === 3 || (isDemoVolunteer && reservedForDemoVolunteer < DEMO_VOLUNTEER_REVIEWABLE)) {
        if (isDemoVolunteer) {
          reservedForDemoVolunteer++;
        }
        continue;
      }
      // Public review of the organisation, from the volunteer who organised the booking.
      const overall = 4 + (this.nextInt(10) < 7 ? 1 : 0);
      const communication = Math.min(5, overall + (this.random.nextBoolean() ? 0 : -1));
      const comment = this.pick(catalogue.REVIEW_COMMENTS);
      // One suspended review so the moderation queue has something in it.
      const status: ReviewStatus = i === 3 ? 'SUSPENDED' : 'PUBLISHED';
      await insert('review', {
        bookingId: booking.id,
        direction: 'VOLUNTEER_TO_ORGANISATION',
        authorUserId: booking.organiser.id,
        organisationId: opportunity.organisationId,
        opportunityId: opportunity.id,
        subjectUserId: null,
        overallRating: overall,
        communicationRating: communication,
        organisationRating: Math.min(5, overall),
        accuracyRating: Math.min(5, overall),
        comment,
        status,
      });
      if (status === 'PUBLISHED') {
        const organisationTotal = organisationTotals.get(opportunity.organisationId) ?? [0, 0];
        organisationTotal[0] += overall;
        organisationTotal[1] += 1;
        organisationTotals.set(opportunity.organisationId, organisationTotal);
        const opportunityTotal = opportunityTotals.get(opportunity.id) ?? [0, 0];
        opportunityTotal[0] += overall;
        opportunityTotal[1] += 1;
        opportunityTotals.set(opportunity.id, opportunityTotal);
      }
      // Private reputation review of the volunteer, from the organisation.
      if (i % 2 === 0) {
        const staff = this.members.get(opportunity.organisationId) ?? [];
        if (staff.length > 0) {
          await insert('review', {
            bookingId: booking.id,
            direction: 'ORGANISATION_TO_VOLUNTEER',
            authorUserId: staff[0].user.id,
            organisationId: opportunity.organisationId,
            opportunityId: opportunity.id,
            subjectUserId: booking.organiser.id,
            communicationRating: 4 + this.nextInt(2),
            reliabilityRating: 4 + this.nextInt(2),
            preparednessRating: 4 + this.nextInt(2),
            comment: this.pick(catalogue.VOLUNTEER_REPUTATION_COMMENTS),
            status: 'PUBLISHED',
          });
        }
      }
    }
    const average = ([sum, count]: [number, number]) => (count === 0 ? null : roundHalfUp(sum / count, 2));
    for (const [organisationId, totals] of organisationTotals) {
      await query('update organisation set rating_average = $2, rating_count = $3 where id = $1', [
        organisationId,
        average(totals),
        totals[1],
      ]);
    }
    for (const [opportunityId, totals] of opportunityTotals) {
      await query('update opportunity set rating_average = $2, rating_count = $3 where id = $1', [
        opportunityId,
        average(totals),
        totals[1],
      ]);
    }
  }

  // ------------------------------------------------------------------ personalisation

  private async createFavourites(volunteers: User[], opportunities: Opportunity[], organisations: OrganisationRow[]): Promise<void> {
    const approved = opportunities.filter((opportunity) => opportunity.moderationStatus === 'APPROVED');
    const verified = organisations.filter((organisation) => organisation.status === 'VERIFIED');
    if (approved.length === 0 || verified.length === 0) {
      return;
    }
    const favourites = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const user = i < 5 ? volunteers[0] : this.pick(volunteers);
      const opportunity = approved[this.nextInt(approved.length)];
      const key = `${user.id}|${opportunity.id}`;
      if (!favourites.has(key)) {
        favourites.add(key);
        await insert('favourite_opportunity', { userId: user.id, opportunityId: opportunity.id });
      }
    }
    for (let i = 0; i < 20; i++) {
      const user = i < 3 ? volunteers[0] : this.pick(volunteers);
      const organisation = verified[this.nextInt(verified.length)];
      const key = `org|${user.id}|${organisation.id}`;
      if (!favourites.has(key)) {
        favourites.add(key);
        await insert('favourite_organisation', { userId: user.id, organisationId: organisation.id });
      }
    }
  }

  private async createSavedSearches(volunteers: User[]): Promise<void> {
    const presets: [string, string, number, number | null, string | null, boolean, boolean][] = [
      ['Weekend gardening near me', 'Manchester', 20, 2, null, false, true],
      ['Corporate team days in Leeds', 'Leeds', 30, 8, null, true, true],
      ['Morning sessions in Bristol', 'Bristol', 15, 1, 'MORNING', false, false],
      ['Anything in Birmingham', 'Birmingham', 25, null, null, false, true],
      ['Full days for the whole team', 'London', 20, 12, 'FULL_DAY', true, false],
    ];
    for (let i = 0; i < presets.length; i++) {
      const [name, location, radius, groupSize, time, corporate, alerts] = presets[i];
      const user = i < 3 ? volunteers[0] : this.pick(volunteers);
      await insert('saved_search', {
        userId: user.id,
        name,
        locationLabel: location,
        radiusKm: radius,
        groupSize,
        timeOfDay: time,
        corporateFriendly: corporate ? true : null,
        alertsEnabled: alerts,
      });
    }
  }

  private async createNotifications(volunteers: User[]): Promise<void> {
    const headline = volunteers[0];
    const seeds: [string, string, string, string, boolean][] = [
      ['BOOKING_ACCEPTED', 'Your booking is confirmed', 'Community garden morning in Manchester on Saturday.', '/my/bookings', false],
      ['MESSAGE_RECEIVED', 'New message', 'Riverbank Conservation Trust replied to your question.', '/messages', false],
      ['SAVED_SEARCH_MATCH', '3 new opportunities match your saved search', 'Weekend gardening near me', '/my/saved-searches', false],
      ['REVIEW_REQUESTED', 'How did it go?', 'Leave a review for Canal clean-up day.', '/my/reviews', true],
      ['BOOKING_REMINDER', 'Your volunteering day is next week', 'Food bank sorting and packing on Thursday.', '/my/bookings', true],
    ];
    for (const [type, title, body, link, read] of seeds) {
      await insert('notification', {
        userId: headline.id,
        type,
        title,
        body,
        linkUrl: link,
        createdAt: new Date(now().getTime() - this.nextInt(72) * HOUR_MS),
        readAt: read ? new Date(now().getTime() - HOUR_MS) : null,
      });
    }
    // A few for other volunteers, so the admin view is not one-sided.
    for (let i = 0; i < 12; i++) {
      const user = this.pick(volunteers);
      await insert('notification', {
        userId: user.id,
        type: 'BOOKING_REQUESTED',
        title: 'Your request was sent',
        body: 'The organisation will respond shortly.',
        linkUrl: '/my/bookings',
        createdAt: new Date(now().getTime() - this.nextInt(200) * HOUR_MS),
      });
    }
  }

  private async createReports(volunteers: User[], opportunities: Opportunity[]): Promise<void> {
    const reasons = await query<{ code: string }>('select code from report_reason where active order by sort_order asc');
    if (reasons.length === 0 || opportunities.length === 0) {
      return;
    }
    const approved = opportunities.filter((opportunity) => opportunity.moderationStatus === 'APPROVED');
    if (approved.length === 0) {
      return;
    }
    const statuses: ReportStatus[] = ['OPEN', 'INVESTIGATING', 'ACTIONED', 'DISMISSED'];
    for (let i = 0; i < 6; i++) {
      const reporter = this.pick(volunteers);
      const details = this.pick(catalogue.REPORT_DETAILS);
      const status = statuses[i % 4];
      const handled = status === 'ACTIONED' || status === 'DISMISSED';
      await insert('content_report', {
        reporterUserId: reporter.id,
        entityType: 'OPPORTUNITY',
        entityId: approved[i % approved.length].id,
        reasonCode: reasons[i % reasons.length].code,
        details,
        status,
        adminNotes: handled ? 'Reviewed by the moderation team.' : null,
        handledAt: handled ? daysAgo(2) : null,
      });
    }
  }

  // ------------------------------------------------------------------ moderation history

  /**
   * The audit trail behind the decisions the seed has already made, so the administration
   * area's audit screen does not demonstrate as empty.
   */
  private async createModerationHistory(
    admin: User,
    organisations: OrganisationRow[],
    opportunities: Opportunity[],
    posts: AvailabilityPostRow[],
  ): Promise<void> {
    const reasonFor = (action: ModerationActionType, subject: string): string | null => {
      switch (action) {
        case 'APPROVE':
          return `Checked and approved: this ${subject} meets the listing standards.`;
        case 'REJECT':
          return `Rejected: this ${subject} did not meet the listing standards.`;
        case 'REQUEST_CHANGES':
          return `Changes requested before this ${subject} can be published.`;
        case 'ARCHIVE':
          return "Archived at the organisation's request.";
        case 'SUSPEND':
          return 'Suspended pending further checks.';
        default:
          return null;
      }
    };
    const record = (entityType: string, entityId: string, action: ModerationActionType, previous: string, next: string, reason: string | null, when: Date) =>
      insert('moderation_action', {
        adminUserId: admin.id,
        entityType,
        entityId,
        action,
        previousState: previous,
        newState: next,
        reason,
        createdAt: when,
      });

    for (const organisation of organisations) {
      const action: ModerationActionType | null =
        organisation.status === 'VERIFIED' ? 'APPROVE' : organisation.status === 'REJECTED' ? 'REJECT' : organisation.status === 'SUSPENDED' ? 'SUSPEND' : null;
      if (action === null) {
        continue; // Still a draft or awaiting review: nobody has decided anything yet.
      }
      await record('ORGANISATION', organisation.id, action, 'PENDING_VERIFICATION', organisation.status, reasonFor(action, 'organisation'), daysAgo(30 + this.nextInt(30)));
    }
    for (const opportunity of opportunities) {
      const status = opportunity.moderationStatus;
      const action: ModerationActionType | null =
        status === 'APPROVED' || status === 'NEEDS_RECONFIRMATION'
          ? 'APPROVE'
          : status === 'REJECTED'
            ? 'REJECT'
            : status === 'CHANGES_REQUESTED'
              ? 'REQUEST_CHANGES'
              : status === 'ARCHIVED'
                ? 'ARCHIVE'
                : null;
      if (action === null) {
        continue;
      }
      await record(
        'OPPORTUNITY',
        opportunity.id,
        action,
        'PENDING_APPROVAL',
        status,
        opportunity.moderationReason ?? reasonFor(action, 'opportunity'),
        daysAgo(20 + this.nextInt(25)),
      );
    }
    for (const post of posts) {
      const action: ModerationActionType | null =
        post.status === 'APPROVED' ? 'APPROVE' : post.status === 'REJECTED' ? 'REJECT' : post.status === 'CHANGES_REQUESTED' ? 'REQUEST_CHANGES' : null;
      if (action === null) {
        continue;
      }
      await record('AVAILABILITY_POST', post.id, action, 'PENDING_APPROVAL', post.status, reasonFor(action, 'availability post'), daysAgo(5 + this.nextInt(20)));
    }
  }

  // ------------------------------------------------------------------ media

  private async attachOpportunityImage(opportunity: Opportunity): Promise<void> {
    // One pending image so the media moderation queue is demonstrable.
    const status = javaHashCode(opportunity.title) % 17 === 0 ? 'PENDING_APPROVAL' : 'APPROVED';
    const mediaId = await this.storeImage(opportunity.title, `opp-${opportunity.id}`, 1200, 800, status);
    await insert('opportunity_image', {
      opportunityId: opportunity.id,
      mediaId,
      caption: opportunity.title,
      sortOrder: 0,
      primaryImage: true,
    });
  }

  private async storeImage(label: string, seed: string, width: number, height: number, status: string): Promise<string> {
    const full = await generatePlaceholder(label, seed, width, height);
    const thumbnail = await generatePlaceholder(label, seed, 480, 320);
    const storage = mediaStorage();
    const key = await storage.store(full, 'jpg');
    await storage.storeAt(thumbnailKey(key), thumbnail);
    const asset = (await insert('media_asset', {
      storageKey: key,
      originalFilename: `${seed}.jpg`,
      contentType: 'image/jpeg',
      sizeBytes: full.length,
      width,
      height,
      moderationStatus: status,
    })) as unknown as { id: string };
    return asset.id;
  }
}

/** Creates the whole dataset and its seed marker in one transaction of its own. */
export async function generateDemoData(): Promise<void> {
  await transaction(async () => {
    await new DemoDataGenerator(config().demoData.randomSeed).generate();
  });
}
