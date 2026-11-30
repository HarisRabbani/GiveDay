/**
 * The small slice of java.time the services rely on.
 *
 * A local date is an ISO `YYYY-MM-DD` string and a local time an `HH:MM:SS` string, which
 * is exactly how PostgreSQL returns `date` and `time` columns and how the API serialises
 * them. Instants are plain `Date` objects.
 */

export const UK = 'Europe/London';

export type LocalDate = string;
export type LocalTime = string;

const DAY_MS = 86_400_000;

function partsIn(instant: Date, zone: string): Record<string, number> {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const result: Record<string, number> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== 'literal') {
      result[part.type] = Number(part.value);
    }
  }
  return result;
}

/** The calendar date at `instant` in `zone` (LocalDate.ofInstant). */
export function dateIn(instant: Date, zone: string = UK): LocalDate {
  const p = partsIn(instant, zone);
  return formatDate(p.year, p.month, p.day);
}

/** The wall-clock time at `instant` in `zone`. */
export function timeIn(instant: Date, zone: string = UK): LocalTime {
  const p = partsIn(instant, zone);
  return `${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
}

/** Offset of `zone` from UTC at `instant`, in milliseconds. */
export function zoneOffsetMs(instant: Date, zone: string): number {
  const p = partsIn(instant, zone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The instant a wall-clock date and time occur in `zone` (LocalDateTime.atZone). */
export function atZone(date: LocalDate, time: LocalTime, zone: string): Date {
  const [y, m, d] = parseDateParts(date);
  const [hh, mm, ss] = parseTimeParts(time);
  const guess = Date.UTC(y, m - 1, d, hh, mm, ss);
  // Two passes settle the offset either side of a daylight-saving transition.
  let instant = new Date(guess - zoneOffsetMs(new Date(guess), zone));
  instant = new Date(guess - zoneOffsetMs(instant, zone));
  return instant;
}

/** Midnight at the start of `date` in `zone`. */
export function startOfDay(date: LocalDate, zone: string = UK): Date {
  return atZone(date, '00:00:00', zone);
}

export function formatDate(year: number, month: number, day: number): LocalDate {
  return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function parseDateParts(date: LocalDate): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number);
  return [y, m, d];
}

function parseTimeParts(time: LocalTime): [number, number, number] {
  const [hh, mm, ss] = time.split(':');
  return [Number(hh), Number(mm), Math.floor(Number(ss ?? 0))];
}

function toUtcDay(date: LocalDate): number {
  const [y, m, d] = parseDateParts(date);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

function fromUtcDay(day: number): LocalDate {
  const date = new Date(day * DAY_MS);
  return formatDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function plusDays(date: LocalDate, days: number): LocalDate {
  return fromUtcDay(toUtcDay(date) + days);
}

export function minusDays(date: LocalDate, days: number): LocalDate {
  return plusDays(date, -days);
}

/** LocalDate.plusMonths: clamps the day to the end of a shorter month. */
export function plusMonths(date: LocalDate, months: number): LocalDate {
  const [y, m, d] = parseDateParts(date);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return formatDate(year, month, Math.min(d, daysInMonth(year, month)));
}

export function plusYears(date: LocalDate, years: number): LocalDate {
  return plusMonths(date, years * 12);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function withDayOfMonth(date: LocalDate, day: number): LocalDate {
  const [y, m] = parseDateParts(date);
  return formatDate(y, m, day);
}

/** Whole days from `from` to `to` (ChronoUnit.DAYS.between). */
export function daysBetween(from: LocalDate, to: LocalDate): number {
  return toUtcDay(to) - toUtcDay(from);
}

/** ISO day of week: 1 = Monday .. 7 = Sunday. */
export function dayOfWeek(date: LocalDate): number {
  const weekday = new Date(toUtcDay(date) * DAY_MS).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

export function compareDates(a: LocalDate, b: LocalDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function isBefore(a: LocalDate, b: LocalDate): boolean {
  return a < b;
}

export function isAfter(a: LocalDate, b: LocalDate): boolean {
  return a > b;
}

/** Normalises `HH:mm`, `HH:mm:ss` or `HH:mm:ss.SSS` to `HH:mm:ss`. */
export function normaliseTime(time: LocalTime): LocalTime {
  const [hh, mm, ss] = parseTimeParts(time);
  return `${pad(hh)}:${pad(mm)}:${pad(ss)}`;
}

export function compareTimes(a: LocalTime, b: LocalTime): number {
  const left = normaliseTime(a);
  const right = normaliseTime(b);
  return left < right ? -1 : left > right ? 1 : 0;
}

export function minutesOfDay(time: LocalTime): number {
  const [hh, mm, ss] = parseTimeParts(time);
  return hh * 60 + mm + ss / 60;
}

/** Duration.between(start, end).toMinutes(): whole minutes, truncated toward zero. */
export function minutesBetween(start: LocalTime, end: LocalTime): number {
  const [h1, m1, s1] = parseTimeParts(start);
  const [h2, m2, s2] = parseTimeParts(end);
  const seconds = h2 * 3600 + m2 * 60 + s2 - (h1 * 3600 + m1 * 60 + s1);
  return Math.trunc(seconds / 60);
}

/**
 * LocalTime.toString(): `HH:mm` when the seconds are zero, `HH:mm:ss` otherwise. Used
 * where the original wrote a time straight into user-facing text.
 */
export function javaTimeString(time: LocalTime): string {
  const [hh, mm, ss] = parseTimeParts(time);
  return ss === 0 ? `${pad(hh)}:${pad(mm)}` : `${pad(hh)}:${pad(mm)}:${pad(ss)}`;
}

export function plusMillis(instant: Date, ms: number): Date {
  return new Date(instant.getTime() + ms);
}

export function plusHours(instant: Date, hours: number): Date {
  return plusMillis(instant, hours * 3_600_000);
}

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const ISO_TIME = /^([01]\d|2[0-3]):([0-5]\d)(:([0-5]\d)(\.\d{1,9})?)?$/;

/** True for a real calendar date in `YYYY-MM-DD` form. */
export function isValidDate(value: string): boolean {
  if (!ISO_DATE.test(value)) {
    return false;
  }
  const [y, m, d] = parseDateParts(value);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function isValidTime(value: string): boolean {
  return ISO_TIME.test(value);
}
