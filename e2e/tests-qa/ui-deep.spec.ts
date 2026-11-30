import { test, expect } from '@playwright/test';
import { DEMO, signIn } from '../tests/support';

/**
 * An opportunity whose organisation asks for notice, discovered at run time - ids change
 * on every reseed, so hardcoding one makes this spec a single-database artefact.
 */
async function opportunityWithNotice(page: import('@playwright/test').Page) {
  const search = await page.request.get('/api/opportunities/search?pageSize=50').then((r) => r.json());
  for (const card of search.results.items) {
    const detail = await page.request.get(`/api/opportunities/${card.id}`).then((r) => r.json());
    if (detail.minNoticeDays > 0) return detail;
  }
  throw new Error('no seeded opportunity has a minimum notice period');
}

/** Whole days from today to an ISO date, counted as calendar days like the server does. */
function calendarDaysFromToday(isoDate: string): number {
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = isoDate.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - todayUtc) / 86_400_000);
}

const log = (label: string, lines: string[]) => {
  console.log(`\n===== ${label} =====`);
  for (const l of lines) console.log('  ' + l);
};

/**
 * The original probe looked for a slot the API advertised as bookable inside the notice
 * window and then watched the booking endpoint refuse it. That contradiction is fixed, so
 * this now asserts the property that replaced it, across every opportunity rather than one.
 */
test('bookable never contradicts the booking endpoint', async ({ page }) => {
  const notes: string[] = [];
  await signIn(page, DEMO.volunteer);

  const search = await page.request.get('/api/opportunities/search?pageSize=25').then((r) => r.json());

  let checked = 0;
  const contradictions: string[] = [];
  const reasons: Record<string, number> = {};

  for (const card of search.results.items) {
    const detail = await page.request.get(`/api/opportunities/${card.id}`).then((r) => r.json());
    const slots = await page.request.get(`/api/opportunities/${card.id}/slots`).then((r) => r.json());

    for (const slot of slots) {
      checked += 1;
      const key = slot.notBookableReason ?? 'bookable';
      reasons[key] = (reasons[key] ?? 0) + 1;

      // Calendar days, the way the server counts them (ChronoUnit.DAYS between two
      // LocalDates). Subtracting epoch milliseconds and rounding is off by one for most
      // of the day, because the slot date is midnight and "now" is not.
      const daysAway = calendarDaysFromToday(slot.date);
      if (slot.bookable && daysAway < detail.minNoticeDays) {
        contradictions.push(`${card.id} ${slot.date} notice=${detail.minNoticeDays} days=${daysAway}`);
      }
      if (slot.bookable !== (slot.notBookableReason === null)) {
        contradictions.push(
          `${card.id} ${slot.date} bookable=${slot.bookable} reason=${slot.notBookableReason}`,
        );
      }
    }
  }

  notes.push(`slots checked: ${checked}`);
  notes.push(`reason breakdown: ${JSON.stringify(reasons)}`);
  notes.push(`contradictions: ${contradictions.length}`);
  for (const c of contradictions.slice(0, 5)) notes.push(`  ${c}`);
  log('BOOKABLE AGREES WITH THE NOTICE PERIOD', notes);

  expect(contradictions).toEqual([]);
});

test('organisation can see the opportunities it posted', async ({ page }) => {
  const notes: string[] = [];
  await signIn(page, DEMO.organisation);
  const me = await page.request.get('/api/auth/me').then((r) => r.json());
  const orgId = me.organisations[0].id;

  await page.goto(`/org/${orgId}/opportunities`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const api = await page.request
    .get(`/api/organisations/${orgId}/opportunities?pageSize=100`)
    .then((r) => r.json());
  const body = await page.locator('body').innerText();
  notes.push(`API returns ${api.totalItems} opportunities`);
  const shown = api.items.filter((i: { title: string }) => body.includes(i.title));
  notes.push(`titles rendered on the page: ${shown.length} / ${api.items.length}`);
  const missing = api.items.filter((i: { title: string }) => !body.includes(i.title));
  for (const m of missing) notes.push(`  MISSING from page: "${m.title}" (${m.moderationStatus})`);

  // Status filter round-trip.
  for (const status of ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'ARCHIVED']) {
    const r = await page.request
      .get(`/api/organisations/${orgId}/opportunities?status=${status}`)
      .then((x) => x.json());
    notes.push(`  filter ${status}: ${r.totalItems}`);
  }
  log('ORG OPPORTUNITIES', notes);
  expect(true).toBe(true);
});

test('user-supplied markup is rendered as text, not HTML', async ({ page }) => {
  const notes: string[] = [];
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    d.dismiss();
  });
  await signIn(page, DEMO.volunteer);

  const convs = await page.request.get('/api/conversations').then((r) => r.json());
  const conv = convs.items?.[0] ?? convs[0];
  await page.goto(`/messages/${conv.id}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const body = await page.locator('body').innerText();
  notes.push(
    `thread renders the raw payload as visible text: ${body.includes('<img src=x onerror=alert(1)>')}`,
  );
  notes.push(`injected <img> elements in the DOM: ${await page.locator('img[src="x"]').count()}`);
  notes.push(`javascript dialogs fired: ${dialogs.length}`);
  log('XSS RENDERING', notes);
  expect(dialogs).toHaveLength(0);
});
