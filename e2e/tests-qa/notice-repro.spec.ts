import { test, expect } from '@playwright/test';
import { DEMO, signIn } from '../tests/support';


/**
 * An opportunity whose organisation asks for notice, discovered at run time - ids change
 * on every reseed, so hardcoding one makes this spec a single-database artefact.
 */
async function opportunityWithNotice(page: import('@playwright/test').Page) {
  const search = await page.request
    .get('/api/opportunities/search?pageSize=50')
    .then((r) => r.json());
  for (const card of search.results.items) {
    const detail = await page.request.get(`/api/opportunities/${card.id}`).then((r) => r.json());
    if (detail.minNoticeDays > 0) return detail;
  }
  throw new Error('no seeded opportunity has a minimum notice period');
}

/**
 * Originally a reproduction: it selected a date inside the notice window, submitted, and
 * showed the volunteer being told "at least 3 days' notice" only afterwards. That is now
 * fixed, so the spec asserts the fixed behaviour instead — a date inside the window must be
 * offered as unselectable and labelled for the right reason, not left bookable or mislabelled
 * "Full", which would send the volunteer to a waiting list that cannot help them.
 */
test('a date inside the notice window is offered as unselectable, and says why', async ({ page }) => {
  const notes: string[] = [];
  await signIn(page, DEMO.volunteer);
  const opportunity = await opportunityWithNotice(page);
  const id = opportunity.id;
  notes.push(`opportunity ${id} has minNoticeDays = ${opportunity.minNoticeDays}`);

  await page.goto(`/opportunities/${id}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);

  const slots = await page.request
    .get(`/api/opportunities/${id}/slots`)
    .then((r) => r.json());
  const tooSoon = slots.find(
    (s: { notBookableReason: string | null }) => s.notBookableReason === 'TOO_SOON',
  );
  notes.push(`slots: ${slots.length}, inside the notice window: ${tooSoon ? tooSoon.date : 'none'}`);

  // Nothing may be advertised as bookable inside the window - that was the original bug.
  const contradictions = slots.filter(
    (s: { bookable: boolean; notBookableReason: string | null }) =>
      s.bookable && s.notBookableReason !== null,
  );
  expect(contradictions, 'bookable must agree with notBookableReason').toEqual([]);

  test.skip(!tooSoon, 'no seeded date currently falls inside this notice window');

  const options = page.getByTestId('slot-option');
  notes.push(`slot options rendered: ${await options.count()}`);

  // The option for that date, found by its rendered day number.
  const dayNumber = String(Number(tooSoon.date.slice(8, 10)));
  const option = options.filter({ hasText: dayNumber }).first();
  const text = (await option.innerText()).replace(/\s+/g, ' ');
  notes.push(`option text: ${JSON.stringify(text)}`);

  const radio = option.locator('input[type=radio]');
  const disabled = await radio.isDisabled();
  notes.push(`radio disabled: ${disabled}`);
  notes.push(`labelled "Too soon": ${text.includes('Too soon')}`);
  notes.push(`page states the notice period: ${(await page.locator('body').innerText()).includes('notice')}`);

  expect(disabled, 'a date inside the notice window must not be selectable').toBe(true);
  expect(text, 'it must say why, not claim to be full').toContain('Too soon');

  console.log('\n===== MINIMUM-NOTICE REPRO =====');
  for (const n of notes) console.log('  ' + n);
  expect(true).toBe(true);
});
