import { findById, insert, queryOne, scalar, transaction, update } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type { MembershipStatus, OrganisationRole } from '../domain/enums.js';
import type { AppUserRow, OrganisationMemberRow } from '../domain/rows.js';
import { mapPage } from '../dto/page.js';
import type { Paging } from '../http/params.js';
import { ApiException } from '../support/apiException.js';
import * as access from './organisationAccess.js';
import { grantPlatformRole, requireOrganisation } from './organisationService.js';

/**
 * Managing who belongs to an organisation. The rule that matters here is that an
 * organisation can never be left without an active administrator, which would make it
 * unmanageable by anyone but a platform admin.
 */

type MemberWithUser = OrganisationMemberRow & { displayName: string; email: string };

function toResponse(member: MemberWithUser) {
  return {
    id: member.id,
    userId: member.userId,
    displayName: member.displayName,
    email: member.email,
    orgRole: member.orgRole,
    status: member.status,
    createdAt: member.createdAt,
  };
}

async function withUser(member: OrganisationMemberRow): Promise<MemberWithUser> {
  const user = await findById<AppUserRow>('app_user', member.userId);
  return { ...member, displayName: user!.displayName, email: user!.email };
}

export async function list(userId: string, organisationId: string, paging: Paging) {
  await access.requireMember(userId, organisationId);
  const page = await pagedQuery<MemberWithUser>(
    `select m.*, u.display_name, u.email from organisation_member m join app_user u on u.id = m.user_id
      where m.organisation_id = $1`,
    [organisationId],
    'm.created_at asc, m.id asc',
    paging,
  );
  return mapPage(page, toResponse);
}

/**
 * Adds an existing GiveDay account to the organisation. Inviting someone with no account
 * is out of scope and reported as such, rather than silently creating a shell account.
 */
export async function invite(
  userId: string,
  organisationId: string,
  request: { email: string | null; orgRole: OrganisationRole | null },
) {
  return transaction(async () => {
    await access.requireAdmin(userId, organisationId);
    const organisation = await requireOrganisation(organisationId);
    const invitee = await queryOne<AppUserRow>('select * from app_user where lower(email) = lower($1)', [
      request.email,
    ]);
    if (!invitee) {
      throw ApiException.unprocessable(
        'member.no_account',
        'Nobody with that email address has a GiveDay account yet. Ask them to register first, then invite them.',
      );
    }
    const existing = await queryOne(
      'select id from organisation_member where organisation_id = $1 and user_id = $2',
      [organisationId, invitee.id],
    );
    if (existing) {
      throw ApiException.conflict('member.already_exists', 'That person is already part of this organisation');
    }
    const member = await insert<OrganisationMemberRow>('organisation_member', {
      organisationId: organisation.id,
      userId: invitee.id,
      orgRole: request.orgRole ?? 'MEMBER',
      status: 'ACTIVE',
    } as OrganisationMemberRow);
    await grantPlatformRole(invitee.id, 'ORGANISATION');
    return toResponse({ ...member, displayName: invitee.displayName, email: invitee.email });
  });
}

export async function updateMember(
  userId: string,
  organisationId: string,
  memberId: string,
  request: { orgRole: OrganisationRole | null; status: MembershipStatus | null },
) {
  return transaction(async () => {
    await access.requireAdmin(userId, organisationId);
    const member = await requireMemberOf(organisationId, memberId);
    const losingAdmin =
      member.orgRole === 'ADMIN' &&
      member.status === 'ACTIVE' &&
      (request.orgRole === 'MEMBER' || (request.status !== null && request.status !== 'ACTIVE'));
    if (losingAdmin) {
      await requireAnotherActiveAdminExists(organisationId, memberId);
    }
    if (request.orgRole !== null) {
      member.orgRole = request.orgRole;
    }
    if (request.status !== null) {
      member.status = request.status;
    }
    return toResponse(await withUser(await update('organisation_member', member)));
  });
}

export async function removeMember(userId: string, organisationId: string, memberId: string): Promise<void> {
  await transaction(async () => {
    await access.requireAdmin(userId, organisationId);
    const member = await requireMemberOf(organisationId, memberId);
    if (member.orgRole === 'ADMIN' && member.status === 'ACTIVE') {
      await requireAnotherActiveAdminExists(organisationId, memberId);
    }
    // Kept as a REMOVED row rather than deleted, so historical attribution survives.
    member.status = 'REMOVED';
    await update('organisation_member', member);
  });
}

async function requireAnotherActiveAdminExists(organisationId: string, excludingMemberId: string): Promise<void> {
  const remainingAdmins = await scalar(
    `select count(*) from organisation_member
      where organisation_id = $1 and org_role = 'ADMIN' and status = 'ACTIVE' and id <> $2`,
    [organisationId, excludingMemberId],
  );
  if (remainingAdmins === 0) {
    throw ApiException.conflict(
      'member.last_admin',
      'This is the only administrator. Make somebody else an administrator first.',
    );
  }
}

async function requireMemberOf(organisationId: string, memberId: string): Promise<OrganisationMemberRow> {
  const member = await findById<OrganisationMemberRow>('organisation_member', memberId);
  // Also guards against acting on a membership belonging to a different organisation.
  if (!member || member.organisationId !== organisationId) {
    throw ApiException.notFound('Member');
  }
  return member;
}
