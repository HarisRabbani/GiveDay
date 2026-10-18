import { describe, expect, it } from 'vitest';
import { bookingRequestSchema } from '../components/opportunities/BookingPanel';
import { availabilityPostSchema } from '../pages/volunteer/AvailabilityPostForm';

/**
 * The rules these forms enforce before anything reaches the server.
 *
 * <p>Only the rules worth having are covered — the required fields a user can plausibly
 * leave blank, the boundaries, and the cross-field rule. Re-stating every `max(200)` in a
 * test would prove nothing except that the schema is copied correctly into the test.
 */

/** A valid post, from which each test breaks exactly one thing. */
function validPost() {
  return {
    postType: 'TEAM' as const,
    companyName: 'Meridian Analytics',
    teamName: 'Platform team',
    volunteerCount: 4,
    locationLabel: 'Manchester',
    postcodeArea: 'M1',
    travelRadiusKm: 30,
    availableFrom: '2026-10-01',
    availableTo: '2026-10-31',
    weekdays: ['1', '2'],
    earliestStartTime: '09:00',
    latestFinishTime: '17:00',
    transportNotes: '',
    budgetPreference: 'ANY' as const,
    environmentPreference: 'ANY' as const,
    physicalPreference: 'ANY' as const,
    introduction: 'Keen to help.',
    contactPreference: 'PLATFORM' as const,
    expiresAt: '2026-12-01',
    activityTypeIds: ['activity-1'],
    causeTypeIds: [],
    skills: '',
  };
}

/** The message Zod reported against a given field path, if any. */
function errorFor(
  result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } },
  field: string,
) {
  if (result.success) return undefined;
  return result.error?.issues.find((issue) => issue.path[0] === field)?.message;
}

describe('availabilityPostSchema', () => {
  it('accepts a complete post', () => {
    expect(availabilityPostSchema.safeParse(validPost()).success).toBe(true);
  });

  it('refuses an end date before the start date', () => {
    // The rule that matters most here: the two fields are individually valid, so only a
    // cross-field check catches "available from October, until September".
    const result = availabilityPostSchema.safeParse({
      ...validPost(),
      availableFrom: '2026-10-31',
      availableTo: '2026-10-01',
    });

    expect(result.success).toBe(false);
    expect(errorFor(result, 'availableTo')).toBe('The end date must be on or after the start date');
  });

  it('accepts a single-day availability, where the dates are equal', () => {
    // A boundary worth pinning: someone offering one day is not an error.
    const result = availabilityPostSchema.safeParse({
      ...validPost(),
      availableFrom: '2026-10-01',
      availableTo: '2026-10-01',
    });

    expect(result.success).toBe(true);
  });

  it('requires at least one day of the week', () => {
    const result = availabilityPostSchema.safeParse({ ...validPost(), weekdays: [] });
    expect(errorFor(result, 'weekdays')).toBe('Choose at least one day of the week');
  });

  it('requires at least one activity type, so a post is discoverable', () => {
    // A post with no activity matches nothing an organisation searches for, so it would be
    // published and then never seen.
    const result = availabilityPostSchema.safeParse({ ...validPost(), activityTypeIds: [] });
    expect(errorFor(result, 'activityTypeIds')).toBe('Choose at least one activity type');
  });

  it('requires a location', () => {
    const result = availabilityPostSchema.safeParse({ ...validPost(), locationLabel: '' });
    expect(errorFor(result, 'locationLabel')).toBe('Enter a location');
  });

  it('refuses a volunteer count below one', () => {
    expect(availabilityPostSchema.safeParse({ ...validPost(), volunteerCount: 0 }).success).toBe(false);
  });

  it('allows the optional free-text fields to be empty', () => {
    const result = availabilityPostSchema.safeParse({
      ...validPost(),
      companyName: '',
      teamName: '',
      introduction: '',
      transportNotes: '',
      postcodeArea: '',
      skills: '',
    });
    expect(result.success).toBe(true);
  });
});

describe('bookingRequestSchema', () => {
  const validBooking = {
    slotId: 'slot-1',
    partySize: 2,
    companyName: '',
    teamName: '',
    volunteerMessage: '',
  };

  it('accepts a complete request', () => {
    expect(bookingRequestSchema.safeParse(validBooking).success).toBe(true);
  });

  it('requires a date to have been chosen', () => {
    // The commonest mistake: filling the form in and pressing the button without picking a
    // date, because the dates are a separate control from the rest.
    const result = bookingRequestSchema.safeParse({ ...validBooking, slotId: '' });
    expect(errorFor(result, 'slotId')).toBe('Choose a date to request');
  });

  it('requires at least one person', () => {
    const result = bookingRequestSchema.safeParse({ ...validBooking, partySize: 0 });
    expect(errorFor(result, 'partySize')).toBe('Enter how many people are coming');
  });

  it('refuses a message longer than the server will accept', () => {
    // Caught here so the user is told before the request is sent and rejected.
    const result = bookingRequestSchema.safeParse({
      ...validBooking,
      volunteerMessage: 'x'.repeat(2001),
    });
    expect(errorFor(result, 'volunteerMessage')).toBe('Keep your message under 2000 characters');
  });

  it('accepts a message at exactly the limit', () => {
    const result = bookingRequestSchema.safeParse({
      ...validBooking,
      volunteerMessage: 'x'.repeat(2000),
    });
    expect(result.success).toBe(true);
  });
});
