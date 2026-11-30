import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { findById, transaction, update } from '../../src/db/db.js';
import type { OpportunityRow } from '../../src/domain/rows.js';
import { errorHandler } from '../../src/http/router.js';
import { OptimisticLockError } from '../../src/support/apiException.js';
import { useTestApp } from './testApp.js';

/**
 * Two people editing the same record at once. Every versioned table carries a `version`
 * column, so the second of two concurrent edits fails rather than silently overwriting the
 * first. What matters to a user is what that failure looks like: a 409 telling them to
 * reload, not a 500. Both halves are asserted here.
 */
describe('optimistic locking', () => {
  const ctx = useTestApp();

  it('refuses a second edit of the same record from a stale copy', async () => {
    const organisation = await ctx.factory.verifiedOrganisation('Concurrent Edit Trust');
    const opportunity = await ctx.factory.approvedOpportunity(organisation, 'Contested listing');

    // Two coordinators open the same opportunity, each in its own transaction.
    const firstCopy = (await transaction(() => findById<OpportunityRow>('opportunity', opportunity.id)))!;
    const secondCopy = (await transaction(() => findById<OpportunityRow>('opportunity', opportunity.id)))!;
    expect(firstCopy.version).toBe(secondCopy.version);

    // The first saves. The version moves on.
    await transaction(async () => {
      const managed = (await findById<OpportunityRow>('opportunity', opportunity.id))!;
      await update('opportunity', { ...managed, title: 'Renamed by the first coordinator' });
    });

    // The second saves from a copy that predates that change. Without the version column
    // this would quietly discard the first coordinator's edit.
    await expect(
      transaction(() => update('opportunity', { ...secondCopy, title: 'Renamed by the second coordinator' })),
    ).rejects.toBeInstanceOf(OptimisticLockError);

    // The first edit stands.
    const stored = await findById<OpportunityRow>('opportunity', opportunity.id);
    expect(stored!.title).toBe('Renamed by the first coordinator');
  });

  it('reports a concurrent-modification conflict as 409, not 500', async () => {
    const app = express();
    app.put('/api/opportunities/abc', () => {
      throw new OptimisticLockError('opportunity');
    });
    app.use(errorHandler);
    const response = await request(app).put('/api/opportunities/abc');
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('concurrent_modification');
    // The user is told what to do about it, and the database's own wording is not passed through.
    expect(response.body.detail).toContain('Reload');
    expect(response.body.detail).not.toContain('transaction');
  });
});
