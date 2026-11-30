import { config } from '../config.js';
import { ApiException } from '../support/apiException.js';

/**
 * Fixed-window rate limiter held in memory.
 *
 * GiveDay deploys as a single application container, so an in-process limiter is the
 * right size for the problem; no Redis is introduced for this. Each key carries the
 * absolute instant at which its window expires, so expired buckets can be swept lazily
 * and the map stays bounded without a background timer.
 */
export class RateLimiter {
  private readonly counters = new Map<string, { windowEnd: number; count: number }>();
  private lastSweep = 0;

  /**
   * Records one attempt and throws 429 when `limit` attempts have already been made by
   * `identity` within the current window.
   */
  check(bucket: string, identity: string | null | undefined, limit: number, windowMs: number): void {
    if (!config().rateLimit.enabled) {
      return;
    }
    const nowSeconds = Math.floor(Date.now() / 1000);
    this.sweepIfDue(nowSeconds);

    const windowSeconds = Math.max(1, Math.floor(windowMs / 1000));
    const windowEnd = (Math.floor(nowSeconds / windowSeconds) + 1) * windowSeconds;
    const key = `${bucket}\u0000${identity ?? 'anonymous'}\u0000${windowEnd}`;

    const counter = this.counters.get(key) ?? { windowEnd, count: 0 };
    counter.count += 1;
    this.counters.set(key, counter);
    if (counter.count > limit) {
      throw ApiException.tooManyRequests('Too many attempts. Please wait a moment and try again.');
    }
  }

  checkLogin(identity: string): void {
    this.check('login', identity, config().rateLimit.loginPerMinute, 60_000);
  }

  checkRegistration(identity: string): void {
    this.check('registration', identity, config().rateLimit.registrationPerHour, 3_600_000);
  }

  checkPasswordReset(identity: string): void {
    this.check('password-reset', identity, config().rateLimit.passwordResetPerHour, 3_600_000);
  }

  checkMessage(identity: string): void {
    this.check('message', identity, config().rateLimit.messagesPerMinute, 60_000);
  }

  checkReport(identity: string): void {
    this.check('report', identity, config().rateLimit.reportsPerHour, 3_600_000);
  }

  /** Drops every bucket whose window has already ended. Runs at most once a minute. */
  private sweepIfDue(nowSeconds: number): void {
    if (nowSeconds - this.lastSweep < 60) {
      return;
    }
    this.lastSweep = nowSeconds;
    for (const [key, counter] of this.counters) {
      if (counter.windowEnd <= nowSeconds) {
        this.counters.delete(key);
      }
    }
  }

  /** Forgets every counter (tests only). */
  reset(): void {
    this.counters.clear();
  }
}

export const rateLimiter = new RateLimiter();
