import { beforeEach, describe, expect, it } from 'vitest';
import { findById, query } from '../../src/db/db.js';
import type { AppUserRow, OpportunityRow } from '../../src/domain/rows.js';
import { daysFromToday, defaultOptions } from '../support/factory.js';
import { truncate, useTestApp } from '../support/testApp.js';

/**
 * The administration area is the most privileged surface in the application, so its
 * boundary is tested from the outside: anonymous and ordinary authenticated callers must
 * be refused on every route, and a decision must leave an audit trail.
 */
const ADMIN_ROUTES = [
  '/api/admin/overview',
  '/api/admin/organisations',
  '/api/admin/opportunities',
  '/api/admin/availability-posts',
  '/api/admin/media',
  '/api/admin/reports',
  '/api/admin/reviews',
  '/api/admin/users',
  '/api/admin/audit',
];

describe('admin authorisation', () => {
  const ctx = useTestApp();
  let admin: AppUserRow;
  let ordinaryUser: AppUserRow;
  let pending: OpportunityRow;

  beforeEach(async () => {
    await truncate('moderation_action', 'opportunity_slot', 'opportunity', 'organisation_member', 'organisation', 'app_user');
    admin = await ctx.factory.admin('boundary-admin@example.com');
    ordinaryUser = await ctx.factory.volunteer('boundary-user@example.com');
    const organisation = await ctx.factory.verifiedOrganisation('Moderated Trust');
    await ctx.factory.member(organisation, await ctx.factory.volunteer('mod-staff@example.com'), 'ADMIN');
    pending = await ctx.factory.opportunity(organisation, 'Awaiting approval', defaultOptions({ moderationStatus: 'PENDING_APPROVAL' }));
    await ctx.factory.slot(pending, daysFromToday(14), '09:00:00', '15:00:00', 8);
  });

  const stored = async () => (await findById<OpportunityRow>('opportunity', pending.id))!;
  const audit = () => query<Record<string, unknown>>('select * from moderation_action');

  it('refuses anonymous callers on every admin route', async () => {
    const client = await ctx.anonymous();
    for (const route of ADMIN_ROUTES) {
      const response = await client.get(route);
      expect(response.status, route).toBe(401);
      expect(response.body.code).toBe('unauthenticated');
    }
  });

  it('refuses an ordinary authenticated user on every admin route', async () => {
    const session = await ctx.signIn(ordinaryUser.email);
    for (const route of ADMIN_ROUTES) {
      const response = await session.get(route);
      expect(response.status, route).toBe(403);
      expect(response.body.code).toBe('forbidden');
    }
  });

  it('does not let an ordinary user make a moderation decision', async () => {
    const session = await ctx.signIn(ordinaryUser.email);
    expect((await session.post(`/api/admin/opportunities/${pending.id}/approve`, {})).status).toBe(403);
    expect((await stored()).moderationStatus).toBe('PENDING_APPROVAL');
    expect(await audit()).toHaveLength(0);
  });

  it('lets an administrator approve, and audits the decision', async () => {
    const session = await ctx.signIn(admin.email);
    expect((await session.get('/api/admin/overview')).status).toBe(200);
    const response = await session.post(`/api/admin/opportunities/${pending.id}/approve`, { reason: 'Looks good' });
    expect(response.status).toBeGreaterThanOrEqual(200);
    expect(response.status).toBeLessThan(300);

    const approved = await stored();
    expect(approved.moderationStatus).toBe('APPROVED');
    expect(approved.publishedAt).not.toBeNull();
    // Approval also asserts the availability is current.
    expect(approved.lastAvailabilityConfirmedAt).not.toBeNull();
    const rows = await audit();
    expect(rows).toHaveLength(1);
    expect(rows[0].entityType).toBe('OPPORTUNITY');
    expect(rows[0].entityId).toBe(pending.id);
    expect(rows[0].previousState).toBe('PENDING_APPROVAL');
    expect(rows[0].newState).toBe('APPROVED');
    expect(rows[0].adminUserId).toBe(admin.id);
  });

  it('requires a reason to reject, but not to approve', async () => {
    const session = await ctx.signIn(admin.email);
    const rejected = await session.post(`/api/admin/opportunities/${pending.id}/reject`, {});
    expect(rejected.status).toBeGreaterThanOrEqual(400);
    expect(rejected.status).toBeLessThan(500);
    expect((await stored()).moderationStatus, 'a rejection without a reason must not take effect').toBe('PENDING_APPROVAL');
    // Approving without a reason is allowed.
    const approved = await session.post(`/api/admin/opportunities/${pending.id}/approve`, {});
    expect(approved.status).toBeLessThan(300);
  });

  it('does not let an administrator suspend their own account', async () => {
    const session = await ctx.signIn(admin.email);
    const response = await session.post(`/api/admin/users/${admin.id}/suspend`, { reason: 'Oops' });
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
    expect((await findById<AppUserRow>('app_user', admin.id))!.status).toBe('ACTIVE');
  });

  it('hides a pending opportunity from the public until it is approved', async () => {
    const anonymous = await ctx.anonymous();
    expect((await anonymous.get(`/api/opportunities/${pending.id}`)).status).toBe(404);
    const session = await ctx.signIn(admin.email);
    expect((await session.post(`/api/admin/opportunities/${pending.id}/approve`, {})).status).toBeLessThan(300);
    expect((await anonymous.get(`/api/opportunities/${pending.id}`)).status).toBe(200);
  });
});
