import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AppUserRow, OpportunityRow, OpportunitySlotRow, OrganisationRow } from '../../src/domain/rows.js';
import { findByOpportunityInRange } from '../../src/repository/slotRepository.js';
import { daysFromToday, unique } from '../support/factory.js';
import { truncate, useTestApp, type Client } from '../support/testApp.js';

/**
 * Exercises every "filter only when the parameter is present" query with the parameter
 * actually absent. PostgreSQL cannot infer the type of a bare NULL bind parameter, so a
 * query written as `($1 is null or lower(x) like ...)` fails at runtime - but only when the
 * value really is null. Tests that always pass a value sail straight past it.
 */
describe('queries with absent filters', () => {
  const ctx = useTestApp();
  let organisation: OrganisationRow;
  let opportunity: OpportunityRow;
  let slot: OpportunitySlotRow;
  let volunteer: AppUserRow;
  let session: Client;
  let admin: Client;

  beforeEach(async () => {
    await truncate('booking', 'opportunity_slot', 'opportunity', 'organisation_member', 'organisation', 'app_user');
    organisation = await ctx.factory.verifiedOrganisation('Nullable Trust');
    volunteer = await ctx.factory.volunteer('nullable@example.com');
    await ctx.factory.member(organisation, volunteer, 'ADMIN');
    opportunity = await ctx.factory.approvedOpportunity(organisation, 'Nullable day');
    slot = await ctx.factory.slot(opportunity, daysFromToday(10), '09:00:00', '12:00:00', 5);
    await ctx.factory.booking(opportunity, slot, volunteer, 1, 'ACCEPTED');
    session = await ctx.signIn(volunteer.email);
    admin = await ctx.signIn((await ctx.factory.admin(unique('nullable-admin'))).email);
  });

  const total = async (client: Client, path: string) => {
    const response = await client.get(path);
    expect(response.status, `${path}: ${response.text}`).toBe(200);
    return response.body.totalItems as number;
  };

  it('searches the organisation directory with no text query', async () => {
    const anonymous = await ctx.anonymous();
    expect(await total(anonymous, '/api/organisations')).toBeGreaterThan(0);
    // And still filters when a value is supplied.
    expect(await total(anonymous, '/api/organisations?q=Nullable')).toBe(1);
    expect(await total(anonymous, '/api/organisations?q=Nonexistent')).toBe(0);
  });

  it('queries a slot range with no date bounds', async () => {
    expect(await findByOpportunityInRange(opportunity.id, null, null)).toHaveLength(1);
    expect(await findByOpportunityInRange(opportunity.id, daysFromToday(0), null)).toHaveLength(1);
    expect(await findByOpportunityInRange(opportunity.id, null, daysFromToday(1))).toHaveLength(0);
  });

  it('searches opportunities for administrators with no text query', async () => {
    expect(await total(admin, '/api/admin/opportunities?status=APPROVED')).toBeGreaterThan(0);
    await total(admin, '/api/admin/opportunities');
  });

  it('queries bookings with no status, date, opportunity or slot filter', async () => {
    expect(await total(session, '/api/bookings/mine')).toBe(1);
    expect(await total(session, `/api/organisations/${organisation.id}/bookings`)).toBe(1);
  });

  it("narrows an organisation's bookings to one opportunity or one date", async () => {
    // Present filters must actually narrow, and one that matches nothing must return nothing.
    const base = `/api/organisations/${organisation.id}/bookings`;
    expect(await total(session, `${base}?opportunityId=${opportunity.id}`)).toBe(1);
    expect(await total(session, `${base}?slotId=${slot.id}`)).toBe(1);
    expect(await total(session, `${base}?opportunityId=${randomUUID()}`)).toBe(0);
  });

  it('queries invitations with no status filter', async () => {
    await total(session, '/api/invitations/mine');
    await total(session, `/api/organisations/${organisation.id}/invitations`);
  });

  it('searches the moderation audit with every filter absent', async () => {
    await total(admin, '/api/admin/audit');
  });

  it('searches users for administrators with no text query and no status filter', async () => {
    // The admin screen calls this with both filters empty by default.
    expect(await total(admin, '/api/admin/users')).toBeGreaterThan(0);
    expect(await total(admin, '/api/admin/users?q=nullable@')).toBe(1);
    expect(await total(admin, '/api/admin/users?status=ACTIVE')).toBeGreaterThan(0);
    expect(await total(admin, '/api/admin/users?q=nobody-matches-this')).toBe(0);
  });

  it('queries reviews with no status filter', async () => {
    await total(admin, '/api/admin/reviews');
    await total(admin, '/api/admin/reviews?status=PUBLISHED');
  });

  it('counts unread messages when the reader has never opened the conversation', async () => {
    expect((await session.get('/api/conversations')).status).toBe(200);
  });
});
