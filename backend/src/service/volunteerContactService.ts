import { exists, findById, queryOne } from '../db/db.js';
import type { AppUserRow } from '../domain/rows.js';
import { ApiException } from '../support/apiException.js';
import * as access from './organisationAccess.js';

/**
 * Whether an organisation may see a volunteer's contact email.
 *
 * GiveDay's default is that organisations reach volunteers through internal messaging and
 * never see an email address. This is the single, deliberate exception, and keeping the
 * whole rule in one place means it can be read, tested and changed without hunting
 * through mappers. Three things must all be true:
 *
 *  1. the caller is a member of the organisation asking;
 *  2. that organisation has an invitation this volunteer ACCEPTED - a volunteer who
 *     ignored or declined an approach has not agreed to anything;
 *  3. the volunteer turned `shareContactWithVerified` on themselves.
 *
 * A volunteer's postal address is never returned by this or anything else.
 */

export interface VolunteerContactResponse {
  volunteerId: string;
  shared: boolean;
  email: string | null;
}

function withheld(volunteerId: string): VolunteerContactResponse {
  return { volunteerId, shared: false, email: null };
}

export async function forOrganisation(
  callerId: string,
  organisationId: string,
  volunteerId: string,
): Promise<VolunteerContactResponse> {
  await access.requireMember(callerId, organisationId);
  const volunteer = await findById<AppUserRow>('app_user', volunteerId);
  if (!volunteer) {
    throw ApiException.notFound('Volunteer');
  }
  const accepted = await exists(
    `select 1 from invitation where organisation_id = $1 and status = 'ACCEPTED' and recipient_user_id = $2`,
    [organisationId, volunteerId],
  );
  if (!accepted) {
    return withheld(volunteerId);
  }
  const profile = await queryOne<{ shareContactWithVerified: boolean }>(
    'select share_contact_with_verified from volunteer_profile where user_id = $1',
    [volunteerId],
  );
  // Reported as withheld rather than refused: the organisation is entitled to ask, and
  // "they have not shared it" is a useful answer. It carries no detail either way.
  return profile?.shareContactWithVerified
    ? { volunteerId, shared: true, email: volunteer.email }
    : withheld(volunteerId);
}
