import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { bookingsApi, type BookingResponse } from '../../api/bookings';
import { applyServerErrorsToForm } from '../../api/errors';
import type { OpportunitySlotResponse } from '../../api/slots';
import { useAuth } from '../../lib/auth';
import { formatDate, formatDuration, formatTimeRange } from '../../lib/format';
import { cn } from '../../lib/utils';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { Input } from '../ui/Input';
import { NumberStepper } from '../ui/NumberStepper';
import { Textarea } from '../ui/Textarea';

export const bookingRequestSchema = z.object({
  slotId: z.string().min(1, 'Choose a date to request'),
  partySize: z.number().min(1, 'Enter how many people are coming'),
  companyName: z.string().max(200).optional().or(z.literal('')),
  teamName: z.string().max(200).optional().or(z.literal('')),
  volunteerMessage: z
    .string()
    .max(2000, 'Keep your message under 2000 characters')
    .optional()
    .or(z.literal('')),
});

type FormValues = z.infer<typeof bookingRequestSchema>;

/**
 * Why a date cannot be taken, in the volunteer's words. "Full" and "too soon" lead to
 * different next steps, so they must not both read as "Full".
 */
const SLOT_UNAVAILABLE_LABELS: Record<
  NonNullable<OpportunitySlotResponse['notBookableReason']>,
  string
> = {
  PAST: 'Passed',
  CANCELLED: 'Cancelled',
  CLOSED: 'Closed',
  TOO_SOON: 'Too soon',
  FULL: 'Full',
};

export interface BookingPanelProps {
  opportunityId: string;
  slots: OpportunitySlotResponse[];
  minGroupSize: number;
  maxGroupSize: number;
  minNoticeDays: number;
}

/**
 * The booking request form on an opportunity's detail page. Anonymous visitors see the
 * same panel but are redirected to sign in first; signed-in volunteers pick a date, set a
 * party size and optionally identify a company/team, then request a place.
 */
export function BookingPanel({
  opportunityId,
  slots,
  minGroupSize,
  maxGroupSize,
  minNoticeDays,
}: BookingPanelProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [confirmation, setConfirmation] = useState<BookingResponse | null>(null);
  const [waitlistedSlotId, setWaitlistedSlotId] = useState<string | null>(null);
  const [waitlistError, setWaitlistError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    control,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(bookingRequestSchema),
    defaultValues: {
      slotId: '',
      partySize: Math.max(1, minGroupSize),
      companyName: '',
      teamName: '',
      volunteerMessage: '',
    },
  });

  const selectedSlotId = watch('slotId');
  const partySize = watch('partySize');

  async function onSubmit(values: FormValues) {
    try {
      const booking = await bookingsApi.request({
        opportunityId,
        slotId: values.slotId,
        partySize: values.partySize,
        companyName: values.companyName || undefined,
        teamName: values.teamName || undefined,
        volunteerMessage: values.volunteerMessage || undefined,
      });
      setConfirmation(booking);
    } catch (error) {
      applyServerErrorsToForm(error, setError);
    }
  }

  async function joinWaitlist(slotId: string) {
    setWaitlistError(null);
    try {
      await bookingsApi.joinWaitlist(slotId, partySize || 1);
      setWaitlistedSlotId(slotId);
    } catch {
      setWaitlistError('Could not join the waiting list. Please try again.');
    }
  }

  if (!user) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return (
      <div className="rounded-lg border border-border bg-white p-5 shadow-card">
        <h2 className="text-lg font-semibold text-ink">Request a place</h2>
        <p className="mt-2 text-sm text-ink-muted">Sign in to request a place on one of the dates below.</p>
        <Button className="mt-4 w-full" size="lg" onClick={() => navigate(`/signin?next=${next}`)}>
          Sign in to book
        </Button>
      </div>
    );
  }

  if (confirmation) {
    return (
      <div
        data-testid="booking-confirmation"
        className="rounded-lg border border-success-light bg-success-light p-5"
      >
        <h2 className="text-lg font-semibold text-ink">Request sent</h2>
        <p className="mt-2 text-sm text-ink-muted">
          Your request (reference <span className="font-medium text-ink">{confirmation.reference}</span>) has
          been sent to the organisation. Track its progress from{' '}
          <Link to="/my/bookings" className="font-medium text-accent hover:underline">
            your bookings
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-white p-5 shadow-card">
      <h2 className="text-lg font-semibold text-ink">Request a place</h2>
      <form className="mt-4 space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
        {errors.root && <Alert variant="error">{errors.root.message}</Alert>}
        {waitlistError && <Alert variant="error">{waitlistError}</Alert>}

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-ink">Choose a date</legend>
          {minNoticeDays > 0 && (
            <p className="mb-2 text-xs text-ink-subtle">
              This organisation needs at least {minNoticeDays}{' '}
              {minNoticeDays === 1 ? 'day' : 'days'} notice, so nearer dates are shown as too soon.
            </p>
          )}
          {errors.slotId && (
            <p role="alert" className="mb-2 text-sm text-danger">
              {errors.slotId.message}
            </p>
          )}
          {slots.length === 0 ? (
            <p className="text-sm text-ink-muted">No upcoming dates are available right now.</p>
          ) : (
            <div className="space-y-2">
              {slots.map((slot) => {
                const unavailable = !slot.bookable;
                // Only a slot that is genuinely full has a waiting list to offer. A date
                // inside the notice period is not full, and joining a list for it would
                // not get anyone a place.
                const isFull = slot.notBookableReason === 'FULL';
                return (
                  <label
                    key={slot.id}
                    data-testid="slot-option"
                    className={cn(
                      'flex cursor-pointer items-start justify-between gap-3 rounded-lg border p-3 text-sm',
                      selectedSlotId === slot.id ? 'border-accent bg-accent-light' : 'border-border',
                      unavailable && 'cursor-not-allowed opacity-70',
                    )}
                  >
                    <span className="flex items-start gap-3">
                      <input
                        type="radio"
                        value={slot.id}
                        disabled={unavailable}
                        className="mt-1 h-4 w-4 border-border text-accent focus:ring-1 focus:ring-accent"
                        {...register('slotId')}
                      />
                      <span>
                        <span className="block font-medium text-ink">{formatDate(slot.date)}</span>
                        <span className="block text-ink-muted">
                          {formatTimeRange(slot.startTime, slot.endTime)} &middot;{' '}
                          {formatDuration(slot.durationMinutes)}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      {unavailable ? (
                        <>
                          <span className="block font-medium text-danger">
                            {SLOT_UNAVAILABLE_LABELS[slot.notBookableReason ?? 'FULL']}
                          </span>
                          {isFull &&
                            slot.waitlistEnabled &&
                            (waitlistedSlotId === slot.id ? (
                              <span className="block text-xs text-success">On the waiting list</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => joinWaitlist(slot.id)}
                                className="text-xs font-medium text-accent hover:underline"
                              >
                                Join the waiting list
                              </button>
                            ))}
                        </>
                      ) : (
                        <span className="block text-ink-muted">{slot.remainingCapacity} spaces left</span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </fieldset>

        <Controller
          control={control}
          name="partySize"
          render={({ field }) => (
            <div>
              <NumberStepper
                testId="party-size"
                label="Number of people"
                value={field.value}
                onChange={field.onChange}
                min={Math.max(1, minGroupSize)}
                max={Math.max(minGroupSize, maxGroupSize)}
              />
            </div>
          )}
        />

        <FormField
          label="Company or team name"
          htmlFor="booking-team-name"
          description="Optional — if you're booking as a workplace or group."
        >
          <Input id="booking-team-name" {...register('teamName')} />
        </FormField>

        <FormField
          label="Message to the organisation"
          htmlFor="booking-message"
          error={errors.volunteerMessage?.message}
        >
          <Textarea
            id="booking-message"
            placeholder="Anything the organisation should know?"
            {...register('volunteerMessage')}
          />
        </FormField>

        <Button
          type="submit"
          size="lg"
          className="w-full"
          loading={isSubmitting}
          data-testid="request-booking"
        >
          Request a place
        </Button>
      </form>
    </div>
  );
}
