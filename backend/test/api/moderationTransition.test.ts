import { beforeEach, describe, expect, it } from 'vitest';
import { findById, scalar } from '../../src/db/db.js';
import type { OpportunityRow, OrganisationRow } from '../../src/domain/rows.js';
import { daysFromToday, defaultOptions } from '../support/factory.js';
import { truncate, useTestApp, type Client } from '../support/testApp.js';

/**
 * A moderation decision is only meaningful on something submitted for moderation.
 * Approving a DRAFT would publish an organisation's unfinished listing without them ever
 * asking, and verifying a DRAFT organisation would grant the badge - and the right to
 * publish - to one that submitted no evidence. Neither may write an audit row either.
 */
describe('moderation transitions', () => {
  const ctx = useTestApp();
  let adminSession: Client;
  let organisation: OrganisationRow;

  beforeEach(async () => {
    await truncate('moderation_action', 'opportunity_slot', 'opportunity', 'organisation_member', 'organisation', 'app_user');
    const admin = await ctx.factory.admin('transition-admin@example.com');
    organisation = await ctx.factory.verifiedOrganisation('Transition Trust');
    await ctx.factory.member(organisation, await ctx.factory.volunteer('transition-staff@example.com'), 'ADMIN');
    adminSession = await ctx.signIn(admin.email);
  });

  async function draftOpportunity(): Promise<OpportunityRow> {
    const draft = await ctx.factory.opportunity(organisation, 'Unfinished draft', defaultOptions({ moderationStatus: 'DRAFT' }));
    await ctx.factory.slot(draft, daysFromToday(14), '09:00:00', '15:00:00', 8);
    return draft;
  }

  const statusOf = async (id: string) => (await findById<OpportunityRow>('opportunity', id))!.moderationStatus;

  it('does not approve a draft opportunity, because it was never submitted', async () => {
    const draft = await draftOpportunity();
    const response = await adminSession.post(`/api/admin/opportunities/${draft.id}/approve`, { reason: 'looks fine' });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('opportunity.not_pending_review');
    // Still a private draft, and nothing was written to the audit trail.
    expect(await statusOf(draft.id)).toBe('DRAFT');
    expect(await scalar('select count(*) from moderation_action')).toBe(0);
  });

  it('does not reject a draft opportunity or send it back for changes either', async () => {
    const draft = await draftOpportunity();
    for (const action of ['reject', 'request-changes']) {
      const response = await adminSession.post(`/api/admin/opportunities/${draft.id}/${action}`, { reason: 'not yet' });
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('opportunity.not_pending_review');
    }
  });

  it('still approves a submitted opportunity normally', async () => {
    const submitted = await ctx.factory.opportunity(
      organisation,
      'Submitted for review',
      defaultOptions({ moderationStatus: 'PENDING_APPROVAL' }),
    );
    await ctx.factory.slot(submitted, daysFromToday(14), '09:00:00', '15:00:00', 8);
    const response = await adminSession.post(`/api/admin/opportunities/${submitted.id}/approve`, { reason: 'approved' });
    expect(response.status).toBe(200);
    expect(await statusOf(submitted.id)).toBe('APPROVED');
  });

  it('still allows suspending an approved opportunity, as a corrective action', async () => {
    const approved = await ctx.factory.approvedOpportunity(organisation, 'Live listing');
    await ctx.factory.slot(approved, daysFromToday(14), '09:00:00', '15:00:00', 8);
    const response = await adminSession.post(`/api/admin/opportunities/${approved.id}/suspend`, {
      reason: 'reported by a volunteer',
    });
    expect(response.status).toBe(200);
    expect(await statusOf(approved.id)).toBe('SUSPENDED');
  });

  it('does not verify a draft organisation, because it never submitted for verification', async () => {
    const draft = await ctx.factory.organisation('Unsubmitted Trust', 'DRAFT', 51.5, -0.1, 'London');
    const response = await adminSession.post(`/api/admin/organisations/${draft.id}/approve`, { reason: 'looks legitimate' });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('organisation.not_pending_verification');
    const stored = (await findById<OrganisationRow>('organisation', draft.id))!;
    expect(stored.status).toBe('DRAFT');
    expect(stored.verifiedAt).toBeNull();
  });

  it('still verifies an organisation awaiting verification', async () => {
    const pending = await ctx.factory.organisation('Submitted Trust', 'PENDING_VERIFICATION', 51.5, -0.1, 'London');
    const response = await adminSession.post(`/api/admin/organisations/${pending.id}/approve`, { reason: 'evidence checked' });
    expect(response.status).toBe(200);
    expect((await findById<OrganisationRow>('organisation', pending.id))!.status).toBe('VERIFIED');
  });
});
