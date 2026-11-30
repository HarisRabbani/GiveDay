import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config.js';
import { getLogger } from '../support/log.js';

const log = getLogger('EmailSender');

/**
 * The model behind GiveDay's one parameterised email template: a heading, paragraphs, an
 * optional call to action and an optional table of facts.
 */
export interface EmailModel {
  heading: string;
  paragraphs: string[];
  actionUrl?: string;
  actionLabel?: string;
  facts?: Record<string, string>;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Renders the notification email. Every value is escaped, so user-supplied content such as
 * a message preview or an organisation name can never inject markup.
 */
export function renderNotificationEmail(subject: string, model: EmailModel, appUrl: string): string {
  const paragraphs = model.paragraphs
    .map((paragraph) => `                        <p style="margin:0 0 12px 0;">${escapeHtml(paragraph)}</p>`)
    .join('\n');
  const facts = model.facts && Object.keys(model.facts).length > 0
    ? `
                <tr>
                    <td style="padding:4px 28px 0 28px;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
                               style="border:1px solid #e7e5e4;border-radius:8px;">
${Object.entries(model.facts)
  .map(
    ([key, value]) => `                            <tr>
                                <td style="padding:9px 14px;font-size:13px;color:#78716c;width:40%;">${escapeHtml(key)}</td>
                                <td style="padding:9px 14px;font-size:14px;color:#1c1917;font-weight:500;">${escapeHtml(value)}</td>
                            </tr>`,
  )
  .join('\n')}
                        </table>
                    </td>
                </tr>`
    : '';
  const action = model.actionUrl
    ? `
                <tr>
                    <td style="padding:20px 28px 24px 28px;">
                        <a href="${escapeHtml(model.actionUrl)}"
                           style="display:inline-block;background-color:#0f766e;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-size:15px;font-weight:600;">${escapeHtml(model.actionLabel ?? 'Open GiveDay')}</a>
                    </td>
                </tr>`
    : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8"/>
    <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
    <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f5f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"
       style="background-color:#f5f5f4;padding:24px 12px;">
    <tr>
        <td align="center">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
                   style="max-width:560px;background-color:#ffffff;border-radius:12px;border:1px solid #e7e5e4;">
                <tr>
                    <td style="padding:24px 28px 4px 28px;">
                        <span style="font-size:18px;font-weight:700;color:#0f766e;">GiveDay</span>
                    </td>
                </tr>
                <tr>
                    <td style="padding:8px 28px 4px 28px;">
                        <h1 style="margin:0 0 12px 0;font-size:20px;line-height:1.3;font-weight:650;color:#1c1917;">${escapeHtml(model.heading)}</h1>
                    </td>
                </tr>
                <tr>
                    <td style="padding:0 28px;font-size:15px;line-height:1.6;color:#44403c;">
${paragraphs}
                    </td>
                </tr>${facts}${action}
                <tr>
                    <td style="padding:16px 28px 24px 28px;border-top:1px solid #e7e5e4;font-size:13px;line-height:1.5;color:#78716c;">
                        <p style="margin:0 0 6px 0;">You are receiving this because you have a GiveDay account.</p>
                        <p style="margin:0;">
                            <a href="${escapeHtml(appUrl + '/account/notifications')}"
                               style="color:#0f766e;">Manage your email preferences</a>
                        </p>
                    </td>
                </tr>
            </table>
        </td>
    </tr>
</table>
</body>
</html>
`;
}

/** Logs `j***@example.com` rather than the full address. */
function redact(address: string | null | undefined): string {
  if (!address) return 'unknown';
  const at = address.indexOf('@');
  if (at <= 0) return '***';
  return address.charAt(0) + '***' + address.slice(at);
}

/**
 * Renders and sends GiveDay emails.
 *
 * Delivery never fails the caller's business transaction: a mail server being down must
 * not stop a booking being accepted. Failures are logged and swallowed, and nothing
 * sensitive is logged - only a redacted address, never a token, password or message body.
 */
export class EmailSender {
  private transporter: Transporter | undefined;

  /** Every message handed over, kept only while a test is capturing them. */
  readonly captured: { to: string; subject: string; html: string }[] = [];
  capture = false;

  private transport(): Transporter {
    if (!this.transporter) {
      const smtp = config().smtp;
      this.transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: false,
        ignoreTLS: !smtp.starttls,
        auth: smtp.auth ? { user: smtp.username, pass: smtp.password } : undefined,
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 5000,
      });
    }
    return this.transporter;
  }

  /** Sends one email. Resolves true when it was handed to the mail server. */
  async send(toAddress: string | null | undefined, subject: string, model: EmailModel): Promise<boolean> {
    const settings = config();
    if (this.capture && toAddress) {
      this.captured.push({ to: toAddress, subject, html: renderNotificationEmail(subject, model, settings.appUrl) });
    }
    if (!settings.email.enabled) {
      log.debug("Email disabled; skipping '{}' to {}", subject, redact(toAddress));
      return false;
    }
    if (!toAddress || toAddress.trim() === '') {
      return false;
    }
    try {
      await this.transport().sendMail({
        from: { name: settings.email.fromName, address: settings.email.fromAddress },
        to: toAddress,
        subject,
        html: renderNotificationEmail(subject, model, settings.appUrl),
      });
      log.info("Sent email '{}' to {}", subject, redact(toAddress));
      return true;
    } catch (error) {
      // Deliberately broad: no email problem may propagate into a business transaction.
      log.warn("Unable to send email '{}' to {}: {}", subject, redact(toAddress), (error as Error).message);
      return false;
    }
  }
}

export const emailSender = new EmailSender();
