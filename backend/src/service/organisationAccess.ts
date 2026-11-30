import { query, queryOne } from '../db/db.js';
import type { OrganisationRole } from '../domain/enums.js';
import type { OrganisationMemberRow, OrganisationRow } from '../domain/rows.js';
import { isPlatformAdmin } from '../security/currentUser.js';
import { ApiException } from '../support/apiException.js';

/**
 * Organisation-scoped authorisation: the IDOR defence for every organisation resource.
 * Every endpoint that acts on behalf of an organisation goes through these checks, which
 * is what prevents a member of one organisation reaching another's bookings, opportunities
 * or volunteers by guessing an identifier. `requireMember`/`requireAdmin` also let a
 * platform administrator through without a membership row.
 */

async function membership(userId: string, organisationId: string): Promise<OrganisationMemberRow | undefined> {
  return queryOne<OrganisationMemberRow>(
    'select * from organisation_member where organisation_id = $1 and user_id = $2',
    [organisationId, userId],
  );
}

/** True when the user is an ACTIVE member of the organisation. */
export async function isMember(userId: string, organisationId: string): Promise<boolean> {
  return (await membership(userId, organisationId))?.status === 'ACTIVE';
}

/** True when the user is an ACTIVE member holding the ADMIN organisation role. */
export async function isAdmin(userId: string, organisationId: string): Promise<boolean> {
  const member = await membership(userId, organisationId);
  return member?.status === 'ACTIVE' && member.orgRole === 'ADMIN';
}

/** Throws 403 unless the user is an active member, or a platform administrator. */
export async function requireMember(userId: string, organisationId: string): Promise<void> {
  if ((await isMember(userId, organisationId)) || isPlatformAdmin()) {
    return;
  }
  throw ApiException.forbidden('You are not a member of this organisation');
}

/** Throws 403 unless the user is an organisation admin, or a platform administrator. */
export async function requireAdmin(userId: string, organisationId: string): Promise<void> {
  if ((await isAdmin(userId, organisationId)) || isPlatformAdmin()) {
    return;
  }
  throw ApiException.forbidden('You are not an administrator of this organisation');
}

/** Throws 403 unless the organisation is VERIFIED. */
export async function requireVerified(organisationId: string): Promise<void> {
  const organisation = await queryOne<Pick<OrganisationRow, 'status'>>(
    'select status from organisation where id = $1',
    [organisationId],
  );
  if (!organisation) {
    throw ApiException.notFound('Organisation');
  }
  if (organisation.status !== 'VERIFIED') {
    throw ApiException.forbidden('This organisation is not verified');
  }
}

/** The caller's role within the organisation, or undefined if they are not an active member. */
export async function roleOf(userId: string, organisationId: string): Promise<OrganisationRole | undefined> {
  const member = await membership(userId, organisationId);
  return member?.status === 'ACTIVE' ? member.orgRole : undefined;
}

/** Organisations the user actively belongs to. */
export async function organisationIdsFor(userId: string): Promise<string[]> {
  const rows = await query<{ organisationId: string }>(
    `select organisation_id from organisation_member
      where user_id = $1 and status = 'ACTIVE' order by created_at, id`,
    [userId],
  );
  return rows.map((row) => row.organisationId);
}
