import { findById, query } from '../db/db.js';
import type { AppUserRow } from '../domain/rows.js';
import { ApiException } from '../support/apiException.js';

/**
 * The view of the signed-in user the frontend keeps in its auth context. Field names and
 * nesting are load bearing - the SPA authenticates every page load against this shape.
 */
export interface CurrentUserResponse {
  id: string;
  email: string;
  displayName: string;
  telephone: string | null;
  roles: string[];
  emailVerified: boolean;
  status: string;
  organisations: {
    id: string;
    name: string;
    role: string;
    status: string;
    verified: boolean;
  }[];
}

export async function platformRolesOf(userId: string): Promise<string[]> {
  const rows = await query<{ role: string }>(
    'select role from user_platform_role where user_id = $1 order by role',
    [userId],
  );
  return rows.map((row) => row.role);
}

export async function describe(userId: string): Promise<CurrentUserResponse> {
  const user = await findById<AppUserRow>('app_user', userId);
  if (!user) {
    throw ApiException.notFound('Account');
  }
  const memberships = await query<{
    organisationId: string;
    name: string;
    orgRole: string;
    status: string;
    organisationStatus: string;
  }>(
    `select m.organisation_id, o.name, m.org_role, m.status, o.status as organisation_status
       from organisation_member m join organisation o on o.id = m.organisation_id
      where m.user_id = $1 and m.status = 'ACTIVE' order by m.created_at, m.id`,
    [userId],
  );
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    telephone: user.telephone,
    roles: await platformRolesOf(userId),
    emailVerified: user.emailVerified,
    status: user.status,
    organisations: memberships.map((member) => ({
      id: member.organisationId,
      name: member.name,
      role: member.orgRole,
      status: member.status,
      verified: member.organisationStatus === 'VERIFIED',
    })),
  };
}
