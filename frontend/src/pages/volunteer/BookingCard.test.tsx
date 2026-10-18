import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { BookingCard } from './BookingCard';
import { ToastProvider } from '../../components/ui/Toast';
import type { BookingResponse } from '../../api/bookings';

const withdraw = vi.fn().mockResolvedValue({});
const cancel = vi.fn().mockResolvedValue({});

vi.mock('../../api/bookings', async () => {
  const actual = await vi.importActual<typeof import('../../api/bookings')>('../../api/bookings');
  return {
    ...actual,
    bookingsApi: {
      ...actual.bookingsApi,
      withdraw: (id: string) => withdraw(id),
      cancel: (id: string, reason: string) => cancel(id, reason),
    },
  };
});

function makeBooking(overrides: Partial<BookingResponse> = {}): BookingResponse {
  return {
    id: 'booking-1',
    reference: 'GD-100001',
    status: 'REQUESTED',
    opportunity: {
      id: 'opp-1',
      title: 'Community garden morning',
      summary: '',
      city: 'London',
      postcode: null,
      venueName: null,
      remote: false,
      primaryImageMediaId: null,
    },
    organisation: {
      id: 'org-1',
      name: 'Riverbank Trust',
      slug: 'riverbank-trust',
      verified: true,
      logoMediaId: null,
      ratingAverage: null,
      ratingCount: 0,
    },
    slot: {
      id: 'slot-1',
      opportunityId: 'opp-1',
      date: '2026-11-17',
      startTime: '10:00:00',
      endTime: '15:00:00',
      durationMinutes: 300,
      capacity: 5,
      bookedCount: 1,
      remainingCapacity: 4,
      minAttendance: null,
      status: 'OPEN',
      waitlistEnabled: true,
      bookable: true,
      notBookableReason: null,
      notes: null,
    },
    organiser: { id: 'user-1', displayName: 'Demo Volunteer' },
    partySize: 1,
    companyName: null,
    teamName: null,
    volunteerMessage: null,
    organisationResponse: null,
    cancellationReason: null,
    hours: 5,
    canWithdraw: true,
    canCancel: false,
    canAccept: false,
    canDecline: false,
    canComplete: false,
    canReview: false,
    conversationId: null,
    requestedAt: '2026-09-01T00:00:00Z',
    acceptedAt: null,
    declinedAt: null,
    withdrawnAt: null,
    cancelledAt: null,
    completedAt: null,
    ...overrides,
  };
}

function renderCard(booking: BookingResponse) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter>
          <BookingCard booking={booking} />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('BookingCard', () => {
  it('withdraws a booking that can still be withdrawn', async () => {
    const user = userEvent.setup();
    renderCard(makeBooking({ canWithdraw: true, canCancel: false }));

    await user.click(screen.getByRole('button', { name: 'Withdraw' }));

    await waitFor(() => expect(withdraw).toHaveBeenCalledWith('booking-1'));
  });

  it('requires a reason before cancelling an accepted booking', async () => {
    const user = userEvent.setup();
    renderCard(makeBooking({ status: 'ACCEPTED', canWithdraw: false, canCancel: true }));

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    const confirmButton = screen.getByRole('button', { name: 'Cancel booking' });
    expect(confirmButton).toBeDisabled();

    await user.type(screen.getByLabelText('Reason for cancelling'), 'Double-booked that day');
    expect(confirmButton).toBeEnabled();

    await user.click(confirmButton);

    await waitFor(() => expect(cancel).toHaveBeenCalledWith('booking-1', 'Double-booked that day'));
  });

  it('does not show withdraw or cancel actions once a booking is completed', () => {
    renderCard(makeBooking({ status: 'COMPLETED', canWithdraw: false, canCancel: false }));

    expect(screen.queryByRole('button', { name: 'Withdraw' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  });
});
