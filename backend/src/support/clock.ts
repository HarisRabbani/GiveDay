import { dateIn } from './time.js';

/**
 * The application clock. Scheduled jobs, token expiry and "today" all read the time from
 * here so that tests can move it, as the original injected a java.time.Clock.
 */

let source: () => Date = () => new Date();

export function now(): Date {
  return source();
}

/** Replaces the clock (tests only). Passing nothing restores the system clock. */
export function setClock(next?: () => Date): void {
  source = next ?? (() => new Date());
}

/** Fixes the clock at one instant (tests only). */
export function fixClock(instant: Date): void {
  const fixed = new Date(instant.getTime());
  source = () => new Date(fixed.getTime());
}

/** Today's date in the UK, where every GiveDay date is understood to fall. */
export function today(): string {
  return dateIn(source());
}
