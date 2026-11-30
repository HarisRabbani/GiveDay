import { beforeEach, describe, expect, it } from 'vitest';
import type { AppUserRow, OpportunityRow, OrganisationRow } from '../../src/domain/rows.js';
import { daysFromToday, unique } from '../support/factory.js';
import { useTestApp, type Client } from '../support/testApp.js';

/**
 * Who may do what to an organisation, across the callers an ordinary user can actually
 * be: anonymous, a signed-in stranger, an administrator of a different organisation, an
 * ordinary member of this one, and one of its administrators. Reading the organisation's
 * own area needs membership; changing the organisation itself needs the ADMIN role. The
 * cross-organisation row matters most: it is where an identifier is guessed.
 */
describe('organisation role matrix', () => {
  const ctx = useTestApp();
  let organisation: OrganisationRow;
  let opportunity: OpportunityRow;
  let anonymous: Client;
  let stranger: Client;
  let rivalAdmin: Client;
  let member: Client;
  let admin: Client;
  let slotDay = 40;

  const signIn = (user: AppUserRow) => ctx.signIn(user.email);

  beforeEach(async () => {
    organisation = await ctx.factory.verifiedOrganisation('Matrix Trust');
    opportunity = await ctx.factory.approvedOpportunity(organisation, 'Matrix day');
    const adminUser = await ctx.factory.volunteer(unique('matrix-admin'));
    await ctx.factory.member(organisation, adminUser, 'ADMIN');
    admin = await signIn(adminUser);
    const memberUser = await ctx.factory.volunteer(unique('matrix-member'));
    await ctx.factory.member(organisation, memberUser, 'MEMBER');
    member = await signIn(memberUser);
    // A fully fledged admin of a completely different organisation.
    const rival = await ctx.factory.verifiedOrganisation('Rival Trust');
    const rivalUser = await ctx.factory.volunteer(unique('matrix-rival'));
    await ctx.factory.member(rival, rivalUser, 'ADMIN');
    rivalAdmin = await signIn(rivalUser);
    stranger = await signIn(await ctx.factory.volunteer(unique('matrix-stranger')));
    anonymous = await ctx.anonymous();
  });

  type Request = (client: Client) => Promise<{ status: number }>;

  async function check(request: Request, client: Client, expected: number) {
    expect((await request(client)).status).toBe(expected);
  }

  const readMembers: Request = (client) => client.get(`/api/organisations/${organisation.id}/members`);
  const readBookings: Request = (client) => client.get(`/api/organisations/${organisation.id}/bookings`);
  // A complete, valid body, so the test measures permissions rather than validation.
  const updateProfile: Request = (client) =>
    client.put(`/api/organisations/${organisation.id}`, {
      name: 'Matrix Trust renamed',
      description: 'Changed by the role matrix test',
      organisationType: 'CHARITY',
      city: 'Manchester',
      latitude: 53.4808,
      longitude: -2.2426,
    });
  // The endpoint adds an existing account, so invite a real one.
  const inviteMember: Request = async (client) => {
    const invitee = await ctx.factory.volunteer(unique('matrix-invitee'));
    return client.post(`/api/organisations/${organisation.id}/members`, { email: invitee.email, orgRole: 'MEMBER' });
  };
  const addSlot: Request = (client) =>
    client.post(`/api/opportunities/${opportunity.id}/slots`, {
      date: daysFromToday(slotDay++),
      startTime: '10:00',
      endTime: '14:00',
      capacity: 6,
      minAttendance: 1,
      waitlistEnabled: true,
    });

  it("needs membership to read an organisation's own area", async () => {
    for (const request of [readMembers, readBookings]) {
      await check(request, anonymous, 401);
      await check(request, stranger, 403);
      await check(request, rivalAdmin, 403);
      // Both roles inside the organisation may read it.
      await check(request, member, 200);
      await check(request, admin, 200);
    }
  });

  it('needs the ADMIN role, not merely membership, to change the organisation itself', async () => {
    await check(updateProfile, anonymous, 401);
    await check(updateProfile, stranger, 403);
    await check(updateProfile, rivalAdmin, 403);
    // Being inside the organisation is not enough to rename it or change who belongs.
    await check(updateProfile, member, 403);
    await check(updateProfile, admin, 200);
    await check(inviteMember, member, 403);
    await check(inviteMember, admin, 201);
    // On a draft organisation, so the refusal is about role rather than it being verified.
    const draft = await ctx.factory.organisation('Draft Trust', 'DRAFT', 53.4808, -2.2426, 'Manchester');
    const draftMember = await ctx.factory.volunteer(unique('draft-member'));
    await ctx.factory.member(draft, draftMember, 'MEMBER');
    const response = await (await signIn(draftMember)).post(`/api/organisations/${draft.id}/submit-verification`);
    expect(response.status).toBe(403);
  });

  it("opens running an organisation's opportunities to any of its members", async () => {
    await check(addSlot, anonymous, 401);
    await check(addSlot, stranger, 403);
    // An admin of another organisation has every permission that matters - within their own.
    await check(addSlot, rivalAdmin, 403);
    // Day-to-day work does not require the ADMIN role.
    await check(addSlot, member, 201);
    await check(addSlot, admin, 201);
  });
});
