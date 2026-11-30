import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { BookingPanel } from './BookingPanel';
import { bookingsApi } from '../../api/bookings';
import { ApiError } from '../../api/client';
import type { OpportunitySlotResponse } from '../../api/slots';

vi.mock('../../api/bookings');

let mockUser: { id: string; displayName: string } | null = { id: 'user-1', displayName: 'Alex' };
vi.mock('../../lib/auth', () => ({
  useAuth: () => ({ user: mockUser }),
}));

const openSlot: OpportunitySlotResponse = {
  id: 'slot-open',
  opportunityId: 'opp-1',
  date: '2026-10-01',
  startTime: '09:00:00',
  endTime: '12:00:00',
  durationMinutes: 180,
  capacity: 10,
  bookedCount: 2,
  remainingCapacity: 8,
  minAttendance: null,
  status: 'OPEN',
  waitlistEnabled: true,
  bookable: true,
  notBookableReason: null,
  notes: null,
};

const fullSlot: OpportunitySlotResponse = {
  ...openSlot,
  id: 'slot-full',
  date: '2026-10-08',
  remainingCapacity: 0,
  bookable: false,
  notBookableReason: 'FULL',
};

function renderPanel(slots: OpportunitySlotResponse[] = [openSlot]) {
  return render(
    <MemoryRouter initialEntries={['/opportunities/opp-1']}>
      <BookingPanel
        opportunityId="opp-1"
        slots={slots}
        minGroupSize={1}
        maxGroupSize={10}
        minNoticeDays={0}
      />
    </MemoryRouter>,
  );
}

describe('BookingPanel', () => {
  beforeEach(() => {
    mockUser = { id: 'user-1', displayName: 'Alex' };
    vi.clearAllMocks();
  });

  it('prompts an anonymous visitor to sign in instead of showing the form', () => {
    mockUser = null;
    renderPanel();

    expect(screen.getByRole('button', { name: 'Sign in to book' })).toBeInTheDocument();
    expect(screen.queryByTestId('request-booking')).not.toBeInTheDocument();
  });

  it('requires a date to be chosen before submitting', async () => {
    const user = userEvent.setup();
    renderPanel();

    await user.click(screen.getByTestId('request-booking'));

    expect(await screen.findByText('Choose a date to request')).toBeInTheDocument();
    expect(bookingsApi.request).not.toHaveBeenCalled();
  });

  it('requests a booking for the chosen slot and shows a confirmation', async () => {
    vi.mocked(bookingsApi.request).mockResolvedValueOnce({
      id: 'booking-1',
      reference: 'GD-1234',
    } as never);
    const user = userEvent.setup();
    renderPanel();

    const slotOption = screen.getByTestId('slot-option');
    await user.click(slotOption.querySelector('input[type="radio"]')!);
    await user.click(screen.getByTestId('request-booking'));

    expect(await screen.findByTestId('booking-confirmation')).toHaveTextContent('GD-1234');
    expect(bookingsApi.request).toHaveBeenCalledWith(
      expect.objectContaining({ opportunityId: 'opp-1', slotId: 'slot-open', partySize: 1 }),
    );
  });

  it('shows the server error when the booking request is rejected', async () => {
    vi.mocked(bookingsApi.request).mockRejectedValueOnce(
      new ApiError({
        status: 409,
        code: 'booking.slot_closed',
        detail: 'That date is not open for bookings',
      }),
    );
    const user = userEvent.setup();
    renderPanel();

    await user.click(screen.getByTestId('slot-option').querySelector('input[type="radio"]')!);
    await user.click(screen.getByTestId('request-booking'));

    expect(await screen.findByRole('alert')).toHaveTextContent('That date is not open for bookings');
  });

  it('offers to join the waiting list for a full slot instead of requesting a place', async () => {
    vi.mocked(bookingsApi.joinWaitlist).mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    renderPanel([fullSlot]);

    expect(screen.getByText('Full')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Join the waiting list' }));

    expect(bookingsApi.joinWaitlist).toHaveBeenCalledWith('slot-full', 1);
    expect(await screen.findByText('On the waiting list')).toBeInTheDocument();
  });
});
