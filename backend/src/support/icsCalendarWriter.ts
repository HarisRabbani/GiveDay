import { atZone, UK, type LocalDate, type LocalTime } from './time.js';

/**
 * Builds RFC 5545 calendar files for accepted bookings.
 *
 * Hand-written rather than pulling in a calendar library: the single VEVENT GiveDay needs
 * is a small, well-specified format, and the escaping and line folding rules are the only
 * subtlety. Times are written in UTC, which every major calendar client accepts.
 */

const CRLF = '\r\n';

/** Everything a calendar entry needs about one accepted booking. */
export interface CalendarEvent {
  bookingReference: string;
  opportunityTitle: string;
  organisationName: string;
  location: string | null;
  description: string | null;
  date: LocalDate;
  startTime: LocalTime;
  endTime: LocalTime;
  url: string | null;
}

function utcStamp(instant: Date): string {
  const iso = instant.toISOString();
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
}

/**
 * Escapes the characters RFC 5545 reserves inside a text value. Backslash must be replaced
 * first, otherwise the escapes introduced below would be escaped again.
 */
export function escapeIcs(value: string | null): string {
  if (value === null) {
    return '';
  }
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n/g, '\\n')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\n');
}

/**
 * `NAME:value`, folded at 75 octets as the specification requires. Continuation lines begin
 * with a single space, and a multi-byte UTF-8 character is never split across a fold.
 */
export function folded(name: string, value: string): string {
  const line = `${name}:${value}`;
  const bytes = Buffer.from(line, 'utf8');
  if (bytes.length <= 75) {
    return line + CRLF;
  }
  let result = '';
  let index = 0;
  let first = true;
  while (index < bytes.length) {
    // Leave room for the leading space on continuation lines.
    const limit = first ? 75 : 74;
    let length = Math.min(limit, bytes.length - index);
    while (length > 1 && index + length < bytes.length && (bytes[index + length] & 0xc0) === 0x80) {
      length--;
    }
    result += (first ? '' : ' ') + bytes.subarray(index, index + length).toString('utf8') + CRLF;
    index += length;
    first = false;
  }
  return result;
}

function buildDescription(event: CalendarEvent): string {
  let description = `Volunteering with ${event.organisationName}.\n`;
  if (event.description !== null && event.description.trim() !== '') {
    description += event.description + '\n';
  }
  return description + `Booking reference: ${event.bookingReference}`;
}

export function writeCalendar(event: CalendarEvent, stamp: Date = new Date()): Buffer {
  // Slot times are local UK wall-clock times; converted to UTC for the file.
  const start = atZone(event.date, event.startTime, UK);
  const end = atZone(event.date, event.endTime, UK);
  let ics = '';
  ics += 'BEGIN:VCALENDAR' + CRLF;
  ics += 'VERSION:2.0' + CRLF;
  ics += 'PRODID:-//GiveDay//Volunteering//EN' + CRLF;
  ics += 'CALSCALE:GREGORIAN' + CRLF;
  ics += 'METHOD:PUBLISH' + CRLF;
  ics += 'BEGIN:VEVENT' + CRLF;
  ics += folded('UID', `${event.bookingReference}@giveday`);
  ics += folded('DTSTAMP', utcStamp(stamp));
  ics += folded('DTSTART', utcStamp(start));
  ics += folded('DTEND', utcStamp(end));
  ics += folded('SUMMARY', escapeIcs(`${event.opportunityTitle} - ${event.organisationName}`));
  if (event.location !== null && event.location.trim() !== '') {
    ics += folded('LOCATION', escapeIcs(event.location));
  }
  ics += folded('DESCRIPTION', escapeIcs(buildDescription(event)));
  if (event.url !== null && event.url.trim() !== '') {
    ics += folded('URL', escapeIcs(event.url));
  }
  ics += folded(`ORGANIZER;CN=${escapeIcs(event.organisationName)}`, 'MAILTO:no-reply@giveday.local');
  ics += 'STATUS:CONFIRMED' + CRLF;
  ics += 'END:VEVENT' + CRLF;
  ics += 'END:VCALENDAR' + CRLF;
  return Buffer.from(ics, 'utf8');
}
