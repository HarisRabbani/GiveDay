import { findById, query, scalar, transaction, update } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type { AccountStatus, ModerationActionType, ModerationStatus, OrganisationStatus, PlatformRole } from '../domain/enums.js';
import type { AppUserRow, OpportunityRow, OrganisationRow } from '../domain/rows.js';
import { mapPage } from '../dto/page.js';
import type { Paging } from '../http/params.js';
import { dispatch } from '../notification/notificationDispatcher.js';
import type { NotificationType } from '../notification/notificationType.js';
import { platformRolesOf } from '../service/currentUserService.js';
import { ApiException } from '../support/apiException.js';
import { now, today } from '../support/clock.js';
import { plusMonths, startOfDay, withDayOfMonth } from '../support/time.js';
import * as moderationAudit from './moderationAudit.js';
import { requireReason } from './moderationReasonPolicy.js';

/**
 * Organisation verification and account-level moderation, platform-wide counts, and
 * account administration (search, suspend, reactivate, platform roles).
 */

// ------------------------------------------------------------------ organisations

async function toAdminOrganisation(organisation: OrganisationRow) {
  return {
    id: organisation.id,
    name: organisation.name,
    slug: organisation.slug,
    organisationType: organisation.organisationType,
    charityNumber: organisation.charityNumber,
    website: organisation.website,
    description: organisation.description,
    publicEmail: organisation.publicEmail,
    publicTelephone: organisation.publicTelephone,
    addressLine1: organisation.addressLine1,
    addressLine2: organisation.addressLine2,
    city: organisation.city,
    postcode: organisation.postcode,
    latitude: organisation.latitude,
    longitude: organisation.longitude,
    status: organisation.status,
    verificationNotes: organisation.verificationNotes,
    verificationSubmittedAt: organisation.verificationSubmittedAt,
    verifiedAt: organisation.verifiedAt,
    rejectedAt: organisation.rejectedAt,
    adminCount: await scalar(
      `select count(*) from organisation_member where organisation_id = $1 and org_role = 'ADMIN' and status = 'ACTIVE'`,
      [organisation.id],
    ),
    createdAt: organisation.createdAt,
    updatedAt: organisation.updatedAt,
  };
}

async function requireOrganisation(organisationId: string): Promise<OrganisationRow> {
  const organisation = await findById<OrganisationRow>('organisation', organisationId);
  if (!organisation) {
    throw ApiException.notFound('Organisation');
  }
  return organisation;
}

/** The organisation queue: oldest application first, defaulting to those awaiting verification. */
export async function searchOrganisations(status: OrganisationStatus | null, text: string | null, paging: Paging) {
  const trimmed = text === null || text.trim() === '' ? null : text.trim();
  const page = await pagedQuery<OrganisationRow>(
    `select * from organisation where status = $1
        and ($2::text is null or lower(name) like '%' || lower($2::text) || '%'
             or lower(city) like '%' || lower($2::text) || '%')`,
    [status ?? 'PENDING_VERIFICATION', trimmed],
    'verification_submitted_at asc nulls last, id asc',
    paging,
  );
  return mapPage(page, toAdminOrganisation);
}

export async function getOrganisation(organisationId: string) {
  return toAdminOrganisation(await requireOrganisation(organisationId));
}

const ORGANISATION_DECISIONS: Partial<
  Record<ModerationActionType, { next: OrganisationStatus; type: NotificationType; title: string }>
> = {
  APPROVE: { next: 'VERIFIED', type: 'ORGANISATION_APPLICATION_APPROVED', title: 'Your organisation is verified' },
  REJECT: { next: 'REJECTED', type: 'ORGANISATION_APPLICATION_REJECTED', title: 'Your organisation was not verified' },
  REQUEST_CHANGES: {
    next: 'CHANGES_REQUESTED',
    type: 'ORGANISATION_CHANGES_REQUESTED',
    title: 'Changes requested on your organisation',
  },
  SUSPEND: { next: 'SUSPENDED', type: 'ORGANISATION_SUSPENDED', title: 'Your organisation has been suspended' },
  RESTORE: { next: 'VERIFIED', type: 'ORGANISATION_APPLICATION_APPROVED', title: 'Your organisation is verified' },
};

async function decideOrganisation(
  adminUserId: string,
  organisationId: string,
  action: ModerationActionType,
  reason: string | null,
): Promise<void> {
  requireReason(action, reason);
  const organisation = await requireOrganisation(organisationId);
  const previous = organisation.status;
  const decision = ORGANISATION_DECISIONS[action];
  if (!decision) {
    throw ApiException.badRequest('moderation.unsupported_action', 'An organisation cannot be archived');
  }
  // A verification decision only makes sense on an organisation that asked to be verified.
  // Verifying a DRAFT grants the badge - and the right to publish - to an organisation that
  // submitted no evidence at all. Suspend and restore stay unconstrained.
  const review = action === 'APPROVE' || action === 'REJECT' || action === 'REQUEST_CHANGES';
  if (review && previous !== 'PENDING_VERIFICATION') {
    throw ApiException.conflict(
      'organisation.not_pending_verification',
      'Only an organisation that has submitted for verification can be approved, rejected or sent back for changes',
    );
  }
  organisation.status = decision.next;
  organisation.verificationNotes = reason;
  if (decision.next === 'VERIFIED' && organisation.verifiedAt === null) {
    organisation.verifiedAt = now();
  }
  if (decision.next === 'REJECTED') {
    organisation.rejectedAt = now();
  }
  const saved = await update('organisation', organisation);
  await moderationAudit.record(adminUserId, 'ORGANISATION', organisationId, action, previous, decision.next, reason);
  const body = reason === null || reason.trim() === '' ? saved.name : `${saved.name} - ${reason}`;
  const admins = await query<{ userId: string }>(
    `select user_id from organisation_member where organisation_id = $1 and status = 'ACTIVE' and org_role = 'ADMIN'
      order by created_at, id`,
    [organisationId],
  );
  for (const admin of admins) {
    await dispatch({
      recipientUserId: admin.userId,
      type: decision.type,
      title: decision.title,
      body,
      linkPath: `/organisations/${organisationId}`,
      entityType: 'ORGANISATION',
      entityId: organisationId,
    });
  }
}

/** Moves the organisation's opportunities between states alongside a suspension or restore. */
async function cascadeToOpportunities(
  adminUserId: string,
  organisationId: string,
  action: ModerationActionType,
  fromStatuses: ModerationStatus[],
  toStatus: ModerationStatus,
  reason: string | null,
): Promise<void> {
  const affected = await query<OpportunityRow>(
    'select * from opportunity where organisation_id = $1 and moderation_status = any($2::text[]) order by created_at, id',
    [organisationId, fromStatuses],
  );
  for (const opportunity of affected) {
    const previous = opportunity.moderationStatus;
    opportunity.moderationStatus = toStatus;
    opportunity.moderationReason = reason;
    if (toStatus === 'APPROVED') {
      opportunity.lastAvailabilityConfirmedAt = now();
    }
    await update('opportunity', opportunity);
    await moderationAudit.record(adminUserId, 'OPPORTUNITY', opportunity.id, action, previous, toStatus, reason);
  }
}

export async function organisationDecision(
  adminUserId: string,
  organisationId: string,
  action: 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES' | 'SUSPEND' | 'RESTORE',
  reason: string | null,
) {
  return transaction(async () => {
    await decideOrganisation(adminUserId, organisationId, action, reason);
    if (action === 'SUSPEND') {
      // Suspending an organisation also removes its approved opportunities from public view.
      await cascadeToOpportunities(adminUserId, organisationId, 'SUSPEND', ['APPROVED'], 'SUSPENDED', reason);
    } else if (action === 'RESTORE') {
      // Restoring returns the opportunities suspended alongside it to APPROVED.
      await cascadeToOpportunities(adminUserId, organisationId, 'RESTORE', ['SUSPENDED'], 'APPROVED', reason);
    }
    return toAdminOrganisation(await requireOrganisation(organisationId));
  });
}

// ------------------------------------------------------------------ overview

/** Platform-wide counts for the admin landing page, each a dedicated count query. */
export async function overview() {
  const date = today();
  const startOfMonth = withDayOfMonth(date, 1);
  const count = (sql: string, params: unknown[] = []) => scalar(`select count(*) from ${sql}`, params);
  return {
    totalUsers: await count('app_user'),
    activeUsers: await count(`app_user where status = 'ACTIVE'`),
    totalOrganisations: await count('organisation'),
    verifiedOrganisations: await count(`organisation where status = 'VERIFIED'`),
    organisationsPendingVerification: await count(`organisation where status = 'PENDING_VERIFICATION'`),
    totalOpportunities: await count('opportunity'),
    approvedOpportunities: await count(`opportunity where moderation_status = 'APPROVED'`),
    opportunitiesPendingApproval: await count(`opportunity where moderation_status = 'PENDING_APPROVAL'`),
    availabilityPostsPendingApproval: await count(`availability_post where status = 'PENDING_APPROVAL'`),
    mediaPendingApproval: await count(`media_asset where moderation_status = 'PENDING_APPROVAL'`),
    openReports: await count(`content_report where status in ('OPEN', 'INVESTIGATING')`),
    upcomingBookings: await count(
      `booking b join opportunity_slot s on s.id = b.slot_id where b.status = 'ACCEPTED' and s.slot_date >= $1`,
      [date],
    ),
    bookingsThisMonth: await count('booking where requested_at between $1 and $2', [
      startOfDay(startOfMonth),
      startOfDay(plusMonths(startOfMonth, 1)),
    ]),
    reviewsPublished: await count(`review where status = 'PUBLISHED'`),
  };
}

// ------------------------------------------------------------------ users

async function toUserSummary(user: AppUserRow) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    status: user.status,
    platformRoles: await platformRolesOf(user.id),
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

async function toUserDetail(user: AppUserRow) {
  const organisations = await query<{ id: string; name: string; orgRole: string; status: string }>(
    `select o.id, o.name, m.org_role, m.status from organisation_member m join organisation o on o.id = m.organisation_id
      where m.user_id = $1 order by m.created_at, m.id`,
    [user.id],
  );
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    telephone: user.telephone,
    emailVerified: user.emailVerified,
    status: user.status,
    platformRoles: await platformRolesOf(user.id),
    organisations: organisations.map((row) => ({ id: row.id, name: row.name, orgRole: row.orgRole, status: row.status })),
    bookingsCount: await scalar('select count(*) from booking where organiser_user_id = $1', [user.id]),
    opportunitiesCreatedCount: await scalar('select count(*) from opportunity where created_by = $1', [user.id]),
    reportsFiledCount: await scalar('select count(*) from content_report where reporter_user_id = $1', [user.id]),
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

async function requireUser(userId: string): Promise<AppUserRow> {
  const user = await findById<AppUserRow>('app_user', userId);
  if (!user) {
    throw ApiException.notFound('Account');
  }
  return user;
}

/** Search accounts by email or display name, newest first. */
export async function searchUsers(text: string | null, status: AccountStatus | null, paging: Paging) {
  const trimmed = text === null || text.trim() === '' ? null : text.trim();
  const page = await pagedQuery<AppUserRow>(
    `select * from app_user where ($1::text is null or status = $1::text)
        and ($2::text is null or lower(email) like '%' || lower($2::text) || '%'
             or lower(display_name) like '%' || lower($2::text) || '%')`,
    [status, trimmed],
    'created_at desc, id desc',
    paging,
  );
  return mapPage(page, toUserSummary);
}

export async function getUser(userId: string) {
  return toUserDetail(await requireUser(userId));
}

export async function suspendUser(adminUserId: string, userId: string, reason: string | null) {
  return transaction(async () => {
    requireReason('SUSPEND', reason);
    if (adminUserId === userId) {
      throw ApiException.conflict('user.cannot_suspend_self', 'You cannot suspend your own account');
    }
    let user = await requireUser(userId);
    const previous = user.status;
    user.status = 'SUSPENDED';
    user = await update('app_user', user);
    await moderationAudit.record(adminUserId, 'USER', userId, 'SUSPEND', previous, 'SUSPENDED', reason);
    await dispatch({
      recipientUserId: userId,
      type: 'ACCOUNT_SUSPENDED',
      title: 'Your account has been suspended',
      body: reason,
      linkPath: null,
      entityType: 'USER',
      entityId: userId,
    });
    return toUserDetail(user);
  });
}

export async function reactivateUser(adminUserId: string, userId: string, reason: string | null) {
  return transaction(async () => {
    let user = await requireUser(userId);
    const previous = user.status;
    user.status = 'ACTIVE';
    user = await update('app_user', user);
    await moderationAudit.record(adminUserId, 'USER', userId, 'RESTORE', previous, 'ACTIVE', reason);
    await dispatch({
      recipientUserId: userId,
      type: 'ACCOUNT_REACTIVATED',
      title: 'Your account has been reactivated',
      body: reason,
      linkPath: null,
      entityType: 'USER',
      entityId: userId,
    });
    return toUserDetail(user);
  });
}

/**
 * Grants or revokes a platform role. Two safeguards, because this is the one action that
 * can lock everybody out of administration: an administrator cannot revoke their own
 * PLATFORM_ADMIN role, and the last remaining administrator's cannot be revoked by anyone.
 */
export async function changeRole(
  adminUserId: string,
  userId: string,
  role: PlatformRole,
  grant: boolean,
  reason: string | null,
) {
  return transaction(async () => {
    const user = await requireUser(userId);
    const roles = await platformRolesOf(userId);
    const held = roles.includes(role);
    if (grant === held) {
      // Reported rather than silently accepted, so an administrator is never left believing
      // they changed something they did not.
      throw ApiException.conflict(
        'user.role_unchanged',
        grant ? 'That account already has this role' : 'That account does not have this role',
      );
    }
    if (!grant && role === 'PLATFORM_ADMIN') {
      if (adminUserId === userId) {
        throw ApiException.conflict('user.cannot_demote_self', 'You cannot remove your own administrator role');
      }
      if ((await scalar(`select count(*) from user_platform_role where role = 'PLATFORM_ADMIN'`)) <= 1) {
        throw ApiException.conflict('user.last_admin', 'The platform must keep at least one administrator');
      }
    }
    if (grant) {
      await query('insert into user_platform_role (user_id, role) values ($1, $2)', [userId, role]);
    } else {
      await query('delete from user_platform_role where user_id = $1 and role = $2', [userId, role]);
    }
    await moderationAudit.record(
      adminUserId,
      'USER',
      userId,
      grant ? 'GRANT_ROLE' : 'REVOKE_ROLE',
      held ? role : null,
      grant ? role : null,
      reason,
    );
    return toUserDetail(user);
  });
}
