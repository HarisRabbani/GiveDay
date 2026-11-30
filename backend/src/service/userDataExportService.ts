import { findById, query } from '../db/db.js';
import type {
  AppUserRow,
  AvailabilityPostRow,
  NotificationPreferenceRow,
  SavedSearchRow,
  VolunteerProfileRow,
} from '../domain/rows.js';
import { ApiException } from '../support/apiException.js';
import { javaTimeString } from '../support/time.js';
import { platformRolesOf } from './currentUserService.js';

/**
 * The "download my data" export: the requester's account, profile, preferences, bookings,
 * availability posts, saved searches and favourites. Other people's data is never
 * included.
 */

/** String.valueOf of a possibly-absent instant, as the original export wrote it. */
function instantText(value: Date | null): string {
  return value === null ? 'null' : value.toISOString();
}

export async function exportData(userId: string): Promise<Record<string, unknown>> {
  const user = await findById<AppUserRow>('app_user', userId);
  if (!user) {
    throw ApiException.notFound('Account');
  }
  const result: Record<string, unknown> = {};
  result.exportedAt = new Date().toISOString();
  result.account = {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    telephone: user.telephone,
    emailVerified: user.emailVerified,
    status: user.status,
    roles: await platformRolesOf(userId),
    createdAt: instantText(user.createdAt),
    lastLoginAt: instantText(user.lastLoginAt),
  };

  const profile = await findById<VolunteerProfileRow>('volunteer_profile', userId);
  if (profile) {
    const interests = await query<{ label: string }>(
      `select t.label from volunteer_profile_activity_type l join activity_type t on t.id = l.activity_type_id
        where l.user_id = $1 order by t.sort_order`,
      [userId],
    );
    const causes = await query<{ label: string }>(
      `select t.label from volunteer_profile_cause_type l join cause_type t on t.id = l.cause_type_id
        where l.user_id = $1 order by t.sort_order`,
      [userId],
    );
    result.profile = {
      homeTown: profile.homeTown,
      postcodeArea: profile.postcodeArea,
      approximateLatitude: profile.latitude,
      approximateLongitude: profile.longitude,
      travelRadiusKm: profile.travelRadiusKm,
      bio: profile.bio,
      skills: profile.skills,
      accessibilityNotes: profile.accessibilityNotes,
      discoverable: profile.discoverable,
      shareContactWithVerified: profile.shareContactWithVerified,
      participateInReputation: profile.participateInReputation,
      interests: interests.map((row) => row.label),
      causes: causes.map((row) => row.label),
    };
  }

  const preference = await findById<NotificationPreferenceRow>('user_notification_preference', userId);
  if (preference) {
    result.notificationPreferences = {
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

  const bookings = await query<{
    reference: string;
    status: string;
    organisation: string;
    opportunity: string;
    slotDate: string;
    startTime: string;
    endTime: string;
    partySize: number;
    companyName: string | null;
    teamName: string | null;
    volunteerMessage: string | null;
    requestedAt: Date | null;
  }>(
    `select b.reference, b.status, org.name as organisation, o.title as opportunity, s.slot_date, s.start_time,
            s.end_time, b.party_size, b.company_name, b.team_name, b.volunteer_message, b.requested_at
       from booking b join opportunity_slot s on s.id = b.slot_id join opportunity o on o.id = b.opportunity_id
       join organisation org on org.id = o.organisation_id
      where b.organiser_user_id = $1 order by s.slot_date desc, s.start_time desc, b.id desc limit 500`,
    [userId],
  );
  result.bookings = bookings.map((booking) => ({
    reference: booking.reference,
    status: booking.status,
    organisation: booking.organisation,
    opportunity: booking.opportunity,
    date: booking.slotDate,
    startTime: javaTimeString(booking.startTime),
    endTime: javaTimeString(booking.endTime),
    partySize: booking.partySize,
    companyName: booking.companyName,
    teamName: booking.teamName,
    yourMessage: booking.volunteerMessage,
    requestedAt: instantText(booking.requestedAt),
  }));

  const posts = await query<AvailabilityPostRow>(
    'select * from availability_post where creator_user_id = $1 order by created_at desc, id desc limit 200',
    [userId],
  );
  result.availabilityPosts = posts.map((post) => ({
    type: post.postType,
    status: post.status,
    location: post.locationLabel,
    volunteerCount: post.volunteerCount,
    availableFrom: post.availableFrom,
    availableTo: post.availableTo,
    introduction: post.introduction,
  }));

  const searches = await query<SavedSearchRow>(
    'select * from saved_search where user_id = $1 order by created_at desc, id desc',
    [userId],
  );
  result.savedSearches = searches.map((search) => ({
    name: search.name,
    location: search.locationLabel,
    radiusKm: search.radiusKm,
    groupSize: search.groupSize,
    alertsEnabled: search.alertsEnabled,
  }));

  const favourites = await query<{ title: string }>(
    `select o.title from favourite_opportunity f join opportunity o on o.id = f.opportunity_id
      where f.user_id = $1 order by f.created_at desc, f.id desc limit 500`,
    [userId],
  );
  result.favouriteOpportunities = favourites.map((favourite) => favourite.title);
  return result;
}
