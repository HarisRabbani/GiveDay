import { randomUUID } from 'node:crypto';
import { findById, insert, query, transaction, update } from '../db/db.js';
import type { AppUserRow, NotificationPreferenceRow, VolunteerProfileRow } from '../domain/rows.js';
import type { NotificationPreferencesUpdate, VolunteerProfileUpdate } from '../dto/requests.js';
import { gazetteer } from '../search/ukLocationGazetteer.js';
import { ApiException } from '../support/apiException.js';
import { now } from '../support/clock.js';
import { compact } from '../support/collections.js';
import { getLogger } from '../support/log.js';
import * as referenceData from './referenceDataService.js';

const log = getLogger('VolunteerProfileService');

/** The volunteer's own profile, notification preferences and account closure. */

function blankToNull(value: string | null | undefined): string | null {
  return value === null || value === undefined || value.trim() === '' ? null : value.trim();
}

async function requireUser(userId: string): Promise<AppUserRow> {
  const user = await findById<AppUserRow>('app_user', userId);
  if (!user) {
    throw ApiException.notFound('Account');
  }
  return user;
}

/**
 * The caller's profile, created on first use if it does not exist yet. Not every account
 * gets its profile row at creation time - the bootstrap administrator and organisation
 * users are created outside registration - and a valid session must never be answered
 * with "Profile not found", a 404 the caller can do nothing about.
 */
async function requireProfile(userId: string): Promise<VolunteerProfileRow> {
  const profile = await findById<VolunteerProfileRow>('volunteer_profile', userId);
  if (profile) {
    return profile;
  }
  await requireUser(userId);
  log.info('Creating the missing volunteer profile for account {}', userId);
  return insert<VolunteerProfileRow>('volunteer_profile', { userId } as VolunteerProfileRow);
}

/** As requireProfile, and for the same reason. */
async function requirePreferences(userId: string): Promise<NotificationPreferenceRow> {
  const preference = await findById<NotificationPreferenceRow>('user_notification_preference', userId);
  if (preference) {
    return preference;
  }
  await requireUser(userId);
  log.info('Creating the missing notification preferences for account {}', userId);
  return insert<NotificationPreferenceRow>('user_notification_preference', { userId } as NotificationPreferenceRow);
}

async function toResponse(profile: VolunteerProfileRow, user: AppUserRow) {
  const activityTypes = await referenceData.linkedActivityTypes('volunteer_profile_activity_type', 'user_id', [user.id]);
  const causeTypes = await referenceData.linkedCauseTypes('volunteer_profile_cause_type', 'user_id', [user.id]);
  return {
    userId: user.id,
    displayName: user.displayName,
    email: user.email,
    telephone: user.telephone,
    homeTown: profile.homeTown,
    postcodeArea: profile.postcodeArea,
    latitude: profile.latitude,
    longitude: profile.longitude,
    travelRadiusKm: profile.travelRadiusKm,
    bio: profile.bio,
    skills: profile.skills,
    accessibilityNotes: profile.accessibilityNotes,
    discoverable: profile.discoverable,
    shareContactWithVerified: profile.shareContactWithVerified,
    participateInReputation: profile.participateInReputation,
    activityTypes: activityTypes.get(user.id) ?? [],
    causeTypes: causeTypes.get(user.id) ?? [],
  };
}

export function toPreferencesResponse(preference: NotificationPreferenceRow) {
  return {
    emailEnabled: preference.emailEnabled,
    emailBookings: preference.emailBookings,
    emailMessages: preference.emailMessages,
    emailInvitations: preference.emailInvitations,
    emailSavedSearches: preference.emailSavedSearches,
    emailReminders: preference.emailReminders,
    emailModeration: preference.emailModeration,
    emailReviews: preference.emailReviews,
  };
}

export async function get(userId: string) {
  return transaction(async () => {
    const profile = await requireProfile(userId);
    return toResponse(profile, await requireUser(userId));
  });
}

export async function updateProfile(userId: string, request: VolunteerProfileUpdate) {
  return transaction(async () => {
    let profile = await requireProfile(userId);
    let user = await requireUser(userId);
    if (request.displayName !== null && request.displayName.trim() !== '') {
      user.displayName = request.displayName.trim();
    }
    user.telephone = blankToNull(request.telephone);
    user = await update('app_user', user);
    Object.assign(profile, {
      homeTown: blankToNull(request.homeTown),
      postcodeArea: blankToNull(request.postcodeArea),
      bio: blankToNull(request.bio),
      skills: blankToNull(request.skills),
      accessibilityNotes: blankToNull(request.accessibilityNotes),
      discoverable: request.discoverable,
      shareContactWithVerified: request.shareContactWithVerified,
      participateInReputation: request.participateInReputation,
    });
    if (request.travelRadiusKm !== null) {
      if (request.travelRadiusKm < 1 || request.travelRadiusKm > 500) {
        throw ApiException.unprocessable('profile.travel_radius', 'Travel radius must be between 1 and 500 km');
      }
      profile.travelRadiusKm = request.travelRadiusKm;
    }
    // Coordinates are approximate and derived from the town or postcode area. A precise
    // home address is never collected.
    if (request.latitude !== null && request.longitude !== null) {
      profile.latitude = request.latitude;
      profile.longitude = request.longitude;
    } else {
      const place = gazetteer().resolve(profile.postcodeArea ?? profile.homeTown);
      if (place) {
        profile.latitude = place.latitude;
        profile.longitude = place.longitude;
      }
    }
    if (request.activityTypeIds !== null) {
      const types = await referenceData.resolveActivityTypes(compact(request.activityTypeIds));
      await referenceData.replaceLinks('volunteer_profile_activity_type', 'user_id', 'activity_type_id', userId, types.map((type) => type.id));
    }
    if (request.causeTypeIds !== null) {
      const types = await referenceData.resolveCauseTypes(compact(request.causeTypeIds));
      await referenceData.replaceLinks('volunteer_profile_cause_type', 'user_id', 'cause_type_id', userId, types.map((type) => type.id));
    }
    profile = await update('volunteer_profile', profile);
    return toResponse(profile, user);
  });
}

export async function getPreferences(userId: string) {
  return transaction(async () => toPreferencesResponse(await requirePreferences(userId)));
}

export async function updatePreferences(userId: string, request: NotificationPreferencesUpdate) {
  return transaction(async () => {
    const preference = await requirePreferences(userId);
    Object.assign(preference, {
      emailEnabled: request.emailEnabled,
      emailBookings: request.emailBookings,
      emailMessages: request.emailMessages,
      emailInvitations: request.emailInvitations,
      emailSavedSearches: request.emailSavedSearches,
      emailReminders: request.emailReminders,
      emailModeration: request.emailModeration,
      emailReviews: request.emailReviews,
    });
    return toPreferencesResponse(await update('user_notification_preference', preference));
  });
}

/**
 * Anonymises the account rather than deleting the row. Bookings an organisation relied
 * on, and the moderation audit trail, must stay coherent, so the row survives with every
 * personal field cleared and a non-routable placeholder email. Anonymised accounts are
 * never emailed again.
 */
export async function deleteAccount(userId: string): Promise<void> {
  await transaction(async () => {
    const user = await requireUser(userId);
    await requireNotSoleOrganisationAdmin(userId);
    Object.assign(user, {
      email: `deleted-${randomUUID()}@deleted.invalid`,
      displayName: 'Deleted user',
      telephone: null,
      status: 'DISABLED',
      emailVerified: false,
      anonymisedAt: now(),
      // A random value so the old password can never be used again.
      passwordHash: `{noop-disabled}${randomUUID()}`,
    });
    await update('app_user', user);
    const profile = await findById<VolunteerProfileRow>('volunteer_profile', userId);
    if (profile) {
      Object.assign(profile, {
        homeTown: null,
        postcodeArea: null,
        latitude: null,
        longitude: null,
        bio: null,
        skills: null,
        accessibilityNotes: null,
        discoverable: false,
        shareContactWithVerified: false,
        participateInReputation: false,
      });
      await update('volunteer_profile', profile);
      await query('delete from volunteer_profile_activity_type where user_id = $1', [userId]);
      await query('delete from volunteer_profile_cause_type where user_id = $1', [userId]);
    }
    log.info('Anonymised account {}', userId);
  });
}

/**
 * Refuses to close the account of an organisation's only administrator. Removing the last
 * administrator through the members endpoint is already refused; closing the account
 * reaches the same end state by a different door and would strand the organisation, so
 * the message says exactly how to clear the blockage.
 */
async function requireNotSoleOrganisationAdmin(userId: string): Promise<void> {
  const stranded = await query<{ name: string }>(
    `select o.name from organisation_member m join organisation o on o.id = m.organisation_id
      where m.user_id = $1 and m.status = 'ACTIVE' and m.org_role = 'ADMIN'
        and not exists (select 1 from organisation_member other
                         where other.organisation_id = m.organisation_id and other.org_role = 'ADMIN'
                           and other.status = 'ACTIVE' and other.id <> m.id)
      order by m.created_at, m.id`,
    [userId],
  );
  if (stranded.length > 0) {
    throw ApiException.conflict(
      'account.last_admin',
      `You are the only administrator of ${stranded.map((row) => row.name).join(', ')}. ` +
        'Make somebody else an administrator first, or ask us to close the organisation, then close your account.',
    );
  }
}
