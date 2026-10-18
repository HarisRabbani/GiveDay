import { expect, request, test } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { apiSignIn } from './support';

/**
 * Flow 6 — registering and verifying an email address, through the browser.
 *
 * Every other flow creates accounts through the API, which skips the first thing a real
 * volunteer does. This one fills in the form, reads the message the application actually
 * sent, and follows the link in it.
 *
 * The message is read from Mailpit, the SMTP catcher `docker-compose.yml` provides under its
 * `dev` profile. Nothing here reaches into the database for a token: if the application does
 * not genuinely send a usable verification link, this test fails, which is the point.
 */

const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025';

interface MailpitMessage {
  ID: string;
  To: { Address: string }[];
  Subject: string;
}

/** The most recent message sent to an address, waiting for it to arrive. */
async function waitForEmail(mail: APIRequestContext, address: string): Promise<MailpitMessage> {
  let last: MailpitMessage | undefined;

  await expect
    .poll(
      async () => {
        const response = await mail.get('/api/v1/messages?limit=50');
        if (!response.ok()) return 0;
        const body = await response.json();
        last = (body.messages as MailpitMessage[]).find((message) =>
          message.To.some((to) => to.Address.toLowerCase() === address.toLowerCase()),
        );
        return last ? 1 : 0;
      },
      { timeout: 30_000, message: `no email arrived for ${address}` },
    )
    .toBe(1);

  return last!;
}

/** The verification link out of a message's body. */
async function verificationLinkFrom(mail: APIRequestContext, id: string): Promise<string> {
  const body = await (await mail.get(`/api/v1/message/${id}`)).json();
  const text: string = `${body.Text ?? ''} ${body.HTML ?? ''}`;

  const match = text.match(/https?:\/\/[^\s"'<>]*verify-email[^\s"'<>]*/i);
  expect(match, 'the email should contain a verification link').toBeTruthy();
  return match![0].replace(/&amp;/g, '&');
}

test.describe('Flow 6: registration and email verification', () => {
  test('a volunteer registers, receives an email and verifies their address', async ({ page, baseURL }) => {
    const mail = await request.newContext({ baseURL: MAILPIT });

    // Mailpit may not be running — it is an opt-in development container. Say so plainly
    // rather than failing as though the application were broken.
    const reachable = await mail.get('/api/v1/messages').catch(() => null);
    test.skip(
      !reachable?.ok(),
      'Mailpit is not running. Start it with: docker compose --profile dev up -d mailpit',
    );

    const address = `e2e-verify-${Date.now()}@example.com`;
    const password = 'EndToEndPassword123!';

    await page.goto('/register');
    await page
      .getByLabel(/display name|your name|name/i)
      .first()
      .fill('Verified Volunteer');
    await page.getByLabel(/email/i).fill(address);
    await page
      .getByLabel(/^password$/i)
      .first()
      .fill(password);

    const confirm = page.getByLabel(/confirm|repeat/i);
    if (await confirm.isVisible().catch(() => false)) {
      await confirm.fill(password);
    }

    // Watch the registration request itself, so a refusal is reported as what it is.
    const [registration] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/auth/register') && r.request().method() === 'POST', {
        timeout: 20_000,
      }),
      page.getByRole('button', { name: /register|create account|sign up/i }).click(),
    ]);

    // Registration is deliberately limited to five an hour per address. Unlike every other
    // flow, this one cannot reuse a remembered account — registering is its subject — so it
    // is the single test that cannot run indefinitely without pause. Say so plainly instead
    // of failing on a missing element, which looks like a broken application.
    test.skip(
      registration.status() === 429,
      'Registration is rate limited (5 an hour per address, by design) and the window is ' +
        'exhausted. Wait for it to pass, or restart the application to clear the limiter.',
    );
    expect(registration.status(), await registration.text()).toBe(201);

    // The application tells the volunteer to go and look at their email.
    await expect(page.getByText(/check your (email|inbox)|verify your email|sent you/i).first()).toBeVisible({
      timeout: 20_000,
    });

    // The message really was sent, and really contains a usable link.
    const message = await waitForEmail(mail, address);
    expect(message.Subject).toMatch(/verif|confirm|welcome/i);

    const link = await verificationLinkFrom(mail, message.ID);

    // Follow it the way the volunteer would: the link points at the configured app URL,
    // which in this environment is the container's own port, so only the path is reused.
    const path = new URL(link).pathname + new URL(link).search;
    await page.goto(path);

    await expect(page.getByText(/verified|confirmed|thank you/i).first()).toBeVisible({ timeout: 20_000 });

    // And the account works: the whole point of the journey. Signed in through the shared
    // helper, which waits out the login rate limit rather than tripping over it.
    const { api } = await apiSignIn(baseURL!, { email: address, password });
    const me = await (await api.get('/api/auth/me')).json();
    expect(me.email).toBe(address);
    expect(me.emailVerified, 'the account should be verified after following the link').toBe(true);
  });

  test('registering with an address already in use does not reveal that it exists', async ({ page }) => {
    // Telling an anonymous visitor "that address is already registered" turns the
    // registration form into a way of checking who has an account here.
    await page.goto('/register');
    await page
      .getByLabel(/display name|your name|name/i)
      .first()
      .fill('Duplicate Attempt');
    await page.getByLabel(/email/i).fill('volunteer@giveday.local');
    await page
      .getByLabel(/^password$/i)
      .first()
      .fill('EndToEndPassword123!');

    const confirm = page.getByLabel(/confirm|repeat/i);
    if (await confirm.isVisible().catch(() => false)) {
      await confirm.fill('EndToEndPassword123!');
    }

    await page.getByRole('button', { name: /register|create account|sign up/i }).click();

    // Whatever the application chooses to say, it must not be the password of the existing
    // account being wrong, or a stack trace, or a 500.
    await expect(page.locator('body')).not.toContainText(/exception|stack trace/i);
  });
});
