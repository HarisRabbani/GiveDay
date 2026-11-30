import { query } from '../db/db.js';
import type { AvailabilityPostRow } from '../domain/rows.js';
import { linkedActivityTypes, linkedCauseTypes, type ActivityTypeDto } from '../service/referenceDataService.js';

/**
 * Availability posts as API responses. The creator is always described by id and display
 * name only, so every shape produced here - owner view, organisation discovery card, admin
 * view - is safe for any of those audiences: none carries the creator's email or telephone.
 */

export interface AvailabilityPostParts {
  creatorDisplayName: string;
  weekdays: number[];
  activityTypes: ActivityTypeDto[];
  causeTypes: ActivityTypeDto[];
  skills: string[];
}

/** Everything the responses need beyond the post row itself, for many posts at once. */
export async function loadPostParts(posts: AvailabilityPostRow[]): Promise<Map<string, AvailabilityPostParts>> {
  const ids = posts.map((post) => post.id);
  const result = new Map<string, AvailabilityPostParts>();
  if (ids.length === 0) {
    return result;
  }
  const creators = await query<{ id: string; displayName: string }>(
    'select id, display_name from app_user where id = any($1::uuid[])',
    [[...new Set(posts.map((post) => post.creatorUserId))]],
  );
  const names = new Map(creators.map((creator) => [creator.id, creator.displayName]));
  const weekdays = await query<{ availabilityPostId: string; weekday: number }>(
    `select availability_post_id, weekday from availability_post_weekday
      where availability_post_id = any($1::uuid[]) order by weekday`,
    [ids],
  );
  const skills = await query<{ availabilityPostId: string; skill: string }>(
    `select availability_post_id, skill from availability_post_skill
      where availability_post_id = any($1::uuid[]) order by skill, id`,
    [ids],
  );
  const activityTypes = await linkedActivityTypes('availability_post_activity_type', 'availability_post_id', ids);
  const causeTypes = await linkedCauseTypes('availability_post_cause_type', 'availability_post_id', ids);
  for (const post of posts) {
    result.set(post.id, {
      creatorDisplayName: names.get(post.creatorUserId) ?? '',
      weekdays: weekdays.filter((row) => row.availabilityPostId === post.id).map((row) => row.weekday),
      activityTypes: activityTypes.get(post.id) ?? [],
      causeTypes: causeTypes.get(post.id) ?? [],
      skills: skills.filter((row) => row.availabilityPostId === post.id).map((row) => row.skill),
    });
  }
  return result;
}

export function toAvailabilityPostResponse(post: AvailabilityPostRow, parts: AvailabilityPostParts) {
  return {
    id: post.id,
    creator: { id: post.creatorUserId, displayName: parts.creatorDisplayName },
    postType: post.postType,
    companyName: post.companyName,
    teamName: post.teamName,
    volunteerCount: post.volunteerCount,
    locationLabel: post.locationLabel,
    postcodeArea: post.postcodeArea,
    latitude: post.latitude,
    longitude: post.longitude,
    travelRadiusKm: post.travelRadiusKm,
    availableFrom: post.availableFrom,
    availableTo: post.availableTo,
    weekdays: parts.weekdays,
    earliestStartTime: post.earliestStartTime,
    latestFinishTime: post.latestFinishTime,
    transportNotes: post.transportNotes,
    budgetPreference: post.budgetPreference,
    environmentPreference: post.environmentPreference,
    physicalPreference: post.physicalPreference,
    introduction: post.introduction,
    contactPreference: post.contactPreference,
    expiresAt: post.expiresAt,
    activityTypes: parts.activityTypes,
    causeTypes: parts.causeTypes,
    skills: parts.skills,
    status: post.status,
    moderationReason: post.moderationReason,
    submittedAt: post.submittedAt,
    approvedAt: post.approvedAt,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
  };
}

/** A post as it appears in an organisation's discovery results: no address, no contact details. */
export function toAvailabilityPostCard(post: AvailabilityPostRow, parts: AvailabilityPostParts, distanceKm: number | null) {
  return {
    id: post.id,
    creator: { id: post.creatorUserId, displayName: parts.creatorDisplayName },
    postType: post.postType,
    companyName: post.companyName,
    teamName: post.teamName,
    volunteerCount: post.volunteerCount,
    locationLabel: post.locationLabel,
    postcodeArea: post.postcodeArea,
    latitude: post.latitude,
    longitude: post.longitude,
    travelRadiusKm: post.travelRadiusKm,
    distanceKm,
    availableFrom: post.availableFrom,
    availableTo: post.availableTo,
    weekdays: parts.weekdays,
    earliestStartTime: post.earliestStartTime,
    latestFinishTime: post.latestFinishTime,
    budgetPreference: post.budgetPreference,
    environmentPreference: post.environmentPreference,
    physicalPreference: post.physicalPreference,
    introduction: post.introduction,
    contactPreference: post.contactPreference,
    activityTypes: parts.activityTypes,
    causeTypes: parts.causeTypes,
    skills: parts.skills,
  };
}
