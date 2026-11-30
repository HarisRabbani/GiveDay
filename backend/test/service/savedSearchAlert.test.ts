import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { config } from '../../src/config.js';
import { query, scalar } from '../../src/db/db.js';
import type { AppUserRow, OrganisationRow } from '../../src/domain/rows.js';
import { SavedSearchRequest, type SavedSearchBody } from '../../src/dto/requests.js';
import { processOne } from '../../src/service/savedSearchAlertScheduler.js';
import * as savedSearchService from '../../src/service/savedSearchService.js';
import { daysFromToday, unique } from '../support/factory.js';
import { useTestApp } from '../support/testApp.js';

/**
 * Saved-search alerts. The part that rots silently is not "did an email go out" but the
 * bookkeeping around it: a volunteer told about the same opportunity every morning
 * unsubscribes, and one emailed forty matches at once does too. So these are mostly about
 * the second run, the cap, and the off switch.
 */
describe('saved search alerts', () => {
  const ctx = useTestApp();

  /**
   * A saved search scoped to one distinctive word. The database is shared and nothing is
   * rolled back, so each test coins its own token and only publishes opportunities
   * carrying it, which keeps the counts meaningful.
   */
  async function savedSearch(user: AppUserRow, token: string, alertsEnabled: boolean) {
    // Every filter the request carries is present, as the validator would leave it.
    const absent = Object.fromEntries(
      Object.keys(SavedSearchRequest.shape).map((field) => [field, null]),
    ) as unknown as SavedSearchBody;
    return savedSearchService.create(user.id, { ...absent, name: `Anything ${token}`, textQuery: token, alertsEnabled });
  }

  /** A token no other test uses, safe for full-text matching. */
  function token(prefix: string): string {
    return prefix + randomUUID().replace(/-/g, '').slice(0, 10);
  }

  async function publishOpportunities(organisation: OrganisationRow, word: string, count: number) {
    for (let i = 0; i < count; i++) {
      const opportunity = await ctx.factory.approvedOpportunity(organisation, `${word} listing ${i}`);
      await ctx.factory.slot(opportunity, daysFromToday(14 + i), '09:00:00', '12:00:00', 5);
    }
  }

  const notified = (searchId: string) =>
    query('select opportunity_id from saved_search_match where saved_search_id = $1', [searchId]).then((rows) => rows.length);
  const notificationsFor = (user: AppUserRow) => scalar('select count(*) from notification where user_id = $1', [user.id]);

  it('alerts a new match once, and never again', async () => {
    const volunteer = await ctx.factory.volunteer(unique('alert-once'));
    const organisation = await ctx.factory.verifiedOrganisation('Alert Once Trust');
    const word = token('freshly');
    await publishOpportunities(organisation, word, 1);
    const search = await savedSearch(volunteer, word, true);

    expect(await processOne(search.id)).toBe(true);
    const afterFirst = await notificationsFor(volunteer);
    expect(afterFirst).toBeGreaterThan(0);
    expect(await notified(search.id)).toBe(1);

    // Nothing has changed since, so the second run must find nothing new.
    expect(await processOne(search.id)).toBe(false);
    expect(await notificationsFor(volunteer)).toBe(afterFirst);
    expect(await notified(search.id)).toBe(1);
  });

  it('reports only opportunities published since the last alert', async () => {
    const volunteer = await ctx.factory.volunteer(unique('alert-new'));
    const organisation = await ctx.factory.verifiedOrganisation('Alert New Trust');
    const word = token('batched');
    await publishOpportunities(organisation, word, 1);
    const search = await savedSearch(volunteer, word, true);
    expect(await processOne(search.id)).toBe(true);

    // One more appears.
    await publishOpportunities(organisation, word, 1);
    expect(await processOne(search.id)).toBe(true);
    // Two alerted in total - the new one, not the old one over again.
    expect(await notified(search.id)).toBe(2);
  });

  it('never reports more opportunities in one run than the configured cap', async () => {
    const cap = config().savedSearch.maxOpportunitiesPerAlert;
    const volunteer = await ctx.factory.volunteer(unique('alert-cap'));
    const organisation = await ctx.factory.verifiedOrganisation('Alert Cap Trust');
    const word = token('bulky');
    await publishOpportunities(organisation, word, cap + 3);
    const search = await savedSearch(volunteer, word, true);

    expect(await processOne(search.id)).toBe(true);
    expect(await notified(search.id)).toBe(cap);
    // The remainder is not lost - the next run picks it up.
    expect(await processOne(search.id)).toBe(true);
    expect(await notified(search.id)).toBe(cap + 3);
  });

  it('leaves a saved search with alerts switched off alone', async () => {
    const volunteer = await ctx.factory.volunteer(unique('alert-off'));
    const organisation = await ctx.factory.verifiedOrganisation('Alert Off Trust');
    const word = token('unwanted');
    await publishOpportunities(organisation, word, 2);
    const search = await savedSearch(volunteer, word, false);

    expect(await processOne(search.id)).toBe(false);
    expect(await notified(search.id)).toBe(0);
    expect(await notificationsFor(volunteer)).toBe(0);
  });

  it('produces no alert at all for a saved search that matches nothing', async () => {
    const volunteer = await ctx.factory.volunteer(unique('alert-empty'));
    const search = await savedSearch(volunteer, token('nothingatall'), true);
    // An alert saying "nothing matched" is noise, so silence is correct.
    expect(await processOne(search.id)).toBe(false);
    expect(await notificationsFor(volunteer)).toBe(0);
  });
});
