import { describe, expect, it } from 'vitest';
import { escapeIcs, folded, writeCalendar, type CalendarEvent } from '../../src/support/icsCalendarWriter.js';

function event(title: string): CalendarEvent {
  return {
    bookingReference: 'GD-ABC123',
    opportunityTitle: title,
    organisationName: 'Canal Trust',
    location: 'Castlefield Basin, Manchester',
    description: 'Bring waterproofs.',
    date: '2026-10-02',
    startTime: '09:00:00',
    endTime: '16:00:00',
    url: 'http://localhost:8080/opportunities/1',
  };
}

describe('ICS calendar writer', () => {
  it('writes a well-formed single event calendar', () => {
    const ics = writeCalendar(event('Canal clean-up')).toString('utf8');
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('VERSION:2.0');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('END:VEVENT');
    expect(ics).toContain('UID:GD-ABC123@giveday');
    expect(ics).toContain('STATUS:CONFIRMED');
    // 09:00 UK time in October is BST, so 08:00 UTC.
    expect(ics).toContain('DTSTART:20261002T080000Z');
    expect(ics).toContain('DTEND:20261002T150000Z');
  });

  it('writes winter times without a daylight saving offset', () => {
    const ics = writeCalendar({
      bookingReference: 'GD-WINTER',
      opportunityTitle: 'Food bank sorting',
      organisationName: 'City Food Bank',
      location: 'Leeds',
      description: 'Warm clothes.',
      date: '2027-01-12',
      startTime: '09:00:00',
      endTime: '12:00:00',
      url: null,
    }).toString('utf8');
    expect(ics).toContain('DTSTART:20270112T090000Z');
  });

  it('escapes reserved characters', () => {
    expect(escapeIcs('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
  });

  it('folds long lines at seventy-five octets', () => {
    const lines = folded('DESCRIPTION', 'x'.repeat(300))
      .split('\r\n')
      .filter((line) => line !== '');
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
    }
    for (const line of lines.slice(1)) {
      expect(line.startsWith(' ')).toBe(true);
    }
  });

  it('does not split multi-byte characters across a fold', () => {
    // Unfolding must reproduce the original text exactly.
    const unfolded = folded('SUMMARY', 'é'.repeat(120)).replace(/\r\n /g, '').replace(/\r\n/g, '');
    expect(unfolded).toBe('SUMMARY:' + 'é'.repeat(120));
  });
});
