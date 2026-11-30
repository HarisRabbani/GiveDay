import { config } from '../config.js';
import { findById, insert, query, transaction, update } from '../db/db.js';
import type { SavedSearchRow } from '../domain/rows.js';
import { dispatch } from '../notification/notificationDispatcher.js';
import { search } from '../search/opportunitySearchService.js';
import { now } from '../support/clock.js';
import { getLogger } from '../support/log.js';
import { toCriteria } from './savedSearchService.js';

const log = getLogger('SavedSearchAlertScheduler');

/**
 * Tells people when something new matches a search they saved.
 *
 * `saved_search_match` records every pairing already notified, and its unique constraint on
 * (saved search, opportunity) is what guarantees nobody is told about the same opportunity
 * twice for the same search. One notification is raised per saved search per run,
 * summarising the new matches - a search matching twenty new listings should not produce
 * twenty alerts.
 */
export async function runSavedSearchAlerts(): Promise<void> {
  const searches = await query<{ id: string }>('select id from saved_search where alerts_enabled = true order by created_at, id');
  if (searches.length === 0) {
    return;
  }
  let alerted = 0;
  for (const saved of searches) {
    try {
      if (await processOne(saved.id)) {
        alerted++;
      }
    } catch (error) {
      // One broken saved search must not stop the rest of the run.
      log.warn('Saved search alert failed for {}: {}', saved.id, (error as Error).message);
    }
  }
  log.info('Saved search alerts: {} of {} searches had new matches', alerted, searches.length);
}

/** True when this saved search produced an alert. */
export async function processOne(savedSearchId: string): Promise<boolean> {
  return transaction(async () => {
    const saved = await findById<SavedSearchRow>('saved_search', savedSearchId);
    if (!saved || !saved.alertsEnabled) {
      return false;
    }
    const limit = config().savedSearch.maxOpportunitiesPerAlert;
    const results = (await search(await toCriteria(saved), 0, Math.max(limit * 2, limit))).results.items as {
      id: string;
      title: string;
    }[];
    if (results.length === 0) {
      return false;
    }
    const notified = new Set(
      (
        await query<{ opportunityId: string }>('select opportunity_id from saved_search_match where saved_search_id = $1', [
          savedSearchId,
        ])
      ).map((row) => row.opportunityId),
    );
    const fresh: { id: string; title: string }[] = [];
    for (const card of results) {
      if (fresh.length >= limit) {
        break;
      }
      if (!notified.has(card.id)) {
        fresh.push(card);
      }
    }
    if (fresh.length === 0) {
      return false;
    }
    for (const card of fresh) {
      await insert('saved_search_match', { savedSearchId, opportunityId: card.id, notifiedAt: now() });
    }
    await dispatch({
      recipientUserId: saved.userId,
      type: 'SAVED_SEARCH_MATCH',
      title:
        fresh.length === 1
          ? `A new opportunity matches "${saved.name}"`
          : `${fresh.length} new opportunities match "${saved.name}"`,
      body: summarise(fresh),
      linkPath: '/my/saved-searches',
      entityType: 'SAVED_SEARCH',
      entityId: saved.id,
    });
    saved.lastNotifiedAt = now();
    await update('saved_search', saved);
    return true;
  });
}

function summarise(matches: { title: string }[]): string {
  let summary = matches
    .slice(0, 3)
    .map((match) => match.title)
    .join('; ');
  if (matches.length > 3) {
    summary += ` and ${matches.length - 3} more`;
  }
  return summary;
}
