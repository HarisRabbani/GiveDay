import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { isApiError } from '../../api/errors';
import { opportunitiesApi } from '../../api/opportunities';
import { slotsApi, type OpportunitySlotResponse } from '../../api/slots';
import { Alert } from '../../components/ui/Alert';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { DateInput } from '../../components/ui/DateInput';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { MultiSelect } from '../../components/ui/MultiSelect';
import { Skeleton } from '../../components/ui/Skeleton';
import { Textarea } from '../../components/ui/Textarea';
import { useToast } from '../../components/ui/Toast';
import { OrgLayout } from './OrgLayout';

const STATUS_TONES: Record<string, BadgeTone> = { OPEN: 'success', CLOSED: 'neutral', CANCELLED: 'danger' };

const WEEKDAY_OPTIONS = [
  { value: '1', label: 'Mon' },
  { value: '2', label: 'Tue' },
  { value: '3', label: 'Wed' },
  { value: '4', label: 'Thu' },
  { value: '5', label: 'Fri' },
  { value: '6', label: 'Sat' },
  { value: '7', label: 'Sun' },
];

const singleSlotSchema = z
  .object({
    date: z.string().min(1, 'Choose a date'),
    startTime: z.string().min(1, 'Choose a start time'),
    endTime: z.string().min(1, 'Choose an end time'),
    capacity: z.coerce.number().int().min(1, 'Must be at least 1'),
    minAttendance: z.union([z.literal(''), z.coerce.number().int().min(1)]).optional(),
    waitlistEnabled: z.boolean(),
    notes: z.string().max(1000).optional().or(z.literal('')),
  })
  .refine((values) => values.endTime > values.startTime, {
    path: ['endTime'],
    message: 'Must be after the start time',
  });

type SingleSlotFormValues = z.infer<typeof singleSlotSchema>;

const generateSchema = z
  .object({
    startDate: z.string().min(1, 'Choose a start date'),
    endDate: z.string().min(1, 'Choose an end date'),
    weekdays: z.array(z.string()).min(1, 'Choose at least one day of the week'),
    startTime: z.string().min(1, 'Choose a start time'),
    endTime: z.string().min(1, 'Choose an end time'),
    capacity: z.coerce.number().int().min(1, 'Must be at least 1'),
    minAttendance: z.union([z.literal(''), z.coerce.number().int().min(1)]).optional(),
    waitlistEnabled: z.boolean(),
    notes: z.string().max(1000).optional().or(z.literal('')),
  })
  .refine((values) => values.endDate >= values.startDate, {
    path: ['endDate'],
    message: 'Must be on or after the start date',
  })
  .refine((values) => values.endTime > values.startTime, {
    path: ['endTime'],
    message: 'Must be after the start time',
  });

type GenerateFormValues = z.infer<typeof generateSchema>;

function friendlyError(error: unknown): string {
  return isApiError(error) ? (error.detail ?? error.message) : 'Something went wrong. Please try again.';
}

export default function OrgOpportunitySlots() {
  const { opportunityId = '' } = useParams<{ orgId: string; opportunityId: string }>();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [generateSummary, setGenerateSummary] = useState<{ created: number; skipped: number } | null>(null);

  const opportunityQuery = useQuery({
    queryKey: ['opportunity', opportunityId],
    queryFn: () => opportunitiesApi.get(opportunityId),
    enabled: Boolean(opportunityId),
  });

  const slotsQuery = useQuery({
    queryKey: ['opportunity', opportunityId, 'slots'],
    queryFn: () => slotsApi.listForOrganisation(opportunityId),
    enabled: Boolean(opportunityId),
  });

  function invalidateSlots() {
    queryClient.invalidateQueries({ queryKey: ['opportunity', opportunityId, 'slots'] });
  }

  const singleForm = useForm<SingleSlotFormValues>({
    resolver: zodResolver(singleSlotSchema),
    defaultValues: {
      date: '',
      startTime: '',
      endTime: '',
      capacity: 10,
      minAttendance: '',
      waitlistEnabled: false,
      notes: '',
    },
  });

  const generateForm = useForm<GenerateFormValues>({
    resolver: zodResolver(generateSchema),
    defaultValues: {
      startDate: '',
      endDate: '',
      weekdays: [],
      startTime: '',
      endTime: '',
      capacity: 10,
      minAttendance: '',
      waitlistEnabled: false,
      notes: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (values: SingleSlotFormValues) =>
      slotsApi.create(opportunityId, {
        date: values.date,
        startTime: values.startTime,
        endTime: values.endTime,
        capacity: values.capacity,
        minAttendance: values.minAttendance === '' ? undefined : Number(values.minAttendance),
        waitlistEnabled: values.waitlistEnabled,
        notes: values.notes || undefined,
      }),
    onSuccess: () => {
      invalidateSlots();
      setAddOpen(false);
      singleForm.reset();
      showToast({ title: 'Date added', variant: 'success' });
    },
    onError: (error) =>
      showToast({ title: 'Could not add date', description: friendlyError(error), variant: 'error' }),
  });

  const generateMutation = useMutation({
    mutationFn: (values: GenerateFormValues) =>
      slotsApi.generate(opportunityId, {
        startDate: values.startDate,
        endDate: values.endDate,
        weekdays: values.weekdays.map(Number),
        startTime: values.startTime,
        endTime: values.endTime,
        capacity: values.capacity,
        minAttendance: values.minAttendance === '' ? undefined : Number(values.minAttendance),
        waitlistEnabled: values.waitlistEnabled,
        notes: values.notes || undefined,
      }),
    onSuccess: (result) => {
      invalidateSlots();
      generateForm.reset();
      setGenerateSummary({ created: result.created, skipped: result.skipped });
    },
    onError: (error) =>
      showToast({ title: 'Could not generate dates', description: friendlyError(error), variant: 'error' }),
  });

  const lifecycleMutation = useMutation({
    mutationFn: async (vars: { id: string; action: 'cancel' | 'close' | 'open' | 'delete' }) => {
      // Each action returns a different shape; the caller only needs to know it finished.
      if (vars.action === 'cancel') await slotsApi.cancel(vars.id);
      else if (vars.action === 'close') await slotsApi.close(vars.id);
      else if (vars.action === 'open') await slotsApi.open(vars.id);
      else await slotsApi.delete(vars.id);
    },
    onSuccess: () => {
      invalidateSlots();
      showToast({ title: 'Date updated', variant: 'success' });
    },
    onError: (error) =>
      showToast({ title: 'Could not update date', description: friendlyError(error), variant: 'error' }),
  });

  const slots = [...(slotsQuery.data ?? [])].sort((a, b) =>
    (a.date + a.startTime).localeCompare(b.date + b.startTime),
  );

  return (
    <OrgLayout
      title="Manage dates"
      description={opportunityQuery.data ? `Bookable dates for "${opportunityQuery.data.title}"` : undefined}
      actions={
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setAddOpen(true)}>
            Add a date
          </Button>
          <Button data-testid="generate-slots" onClick={() => setGenerateOpen(true)}>
            Generate repeating dates
          </Button>
        </div>
      }
    >
      {slotsQuery.isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      )}

      {slotsQuery.isError && (
        <ErrorState
          description="We couldn't load dates for this opportunity."
          onRetry={() => slotsQuery.refetch()}
        />
      )}

      {slotsQuery.data && slots.length === 0 && (
        <EmptyState
          title="No dates yet"
          description="Add a single date, or generate a repeating schedule, before submitting this opportunity for approval."
        />
      )}

      {slots.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface text-xs font-medium uppercase tracking-wide text-ink-subtle">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Date
                </th>
                <th scope="col" className="px-4 py-3">
                  Time
                </th>
                <th scope="col" className="px-4 py-3">
                  Capacity
                </th>
                <th scope="col" className="px-4 py-3">
                  Spaces left
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-white">
              {slots.map((slot: OpportunitySlotResponse) => (
                <tr key={slot.id}>
                  <td className="px-4 py-3 font-medium text-ink">{slot.date}</td>
                  <td className="px-4 py-3 text-ink-muted">
                    {slot.startTime}&ndash;{slot.endTime}
                  </td>
                  <td className="px-4 py-3 text-ink-muted">
                    {slot.bookedCount}/{slot.capacity}
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{slot.remainingCapacity}</td>
                  <td className="px-4 py-3">
                    <Badge tone={STATUS_TONES[slot.status] ?? 'neutral'}>{slot.status}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      {slot.status === 'OPEN' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => lifecycleMutation.mutate({ id: slot.id, action: 'close' })}
                        >
                          Close
                        </Button>
                      )}
                      {slot.status === 'CLOSED' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => lifecycleMutation.mutate({ id: slot.id, action: 'open' })}
                        >
                          Reopen
                        </Button>
                      )}
                      {slot.status !== 'CANCELLED' && (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => {
                            if (window.confirm('Cancel this date? Anyone booked will need to be told.')) {
                              lifecycleMutation.mutate({ id: slot.id, action: 'cancel' });
                            }
                          }}
                        >
                          Cancel
                        </Button>
                      )}
                      {slot.bookedCount === 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (window.confirm('Delete this date? This cannot be undone.')) {
                              lifecycleMutation.mutate({ id: slot.id, action: 'delete' });
                            }
                          }}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add a date">
        <form
          onSubmit={singleForm.handleSubmit((values) => createMutation.mutate(values))}
          noValidate
          className="space-y-4"
        >
          {singleForm.formState.errors.root && (
            <Alert variant="error">{singleForm.formState.errors.root.message}</Alert>
          )}
          <FormField label="Date" error={singleForm.formState.errors.date?.message} required>
            <DateInput {...singleForm.register('date')} />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Start time" error={singleForm.formState.errors.startTime?.message} required>
              <Input type="time" {...singleForm.register('startTime')} />
            </FormField>
            <FormField label="End time" error={singleForm.formState.errors.endTime?.message} required>
              <Input type="time" {...singleForm.register('endTime')} />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Capacity" error={singleForm.formState.errors.capacity?.message} required>
              <Input type="number" min={1} {...singleForm.register('capacity')} />
            </FormField>
            <FormField label="Minimum attendance" error={singleForm.formState.errors.minAttendance?.message}>
              <Input type="number" min={1} {...singleForm.register('minAttendance')} />
            </FormField>
          </div>
          <Controller
            control={singleForm.control}
            name="waitlistEnabled"
            render={({ field }) => (
              <Checkbox
                id="single-waitlist"
                label="Allow a waitlist once full"
                checked={field.value}
                onChange={(e) => field.onChange(e.target.checked)}
              />
            )}
          />
          <FormField label="Notes" error={singleForm.formState.errors.notes?.message}>
            <Textarea rows={2} {...singleForm.register('notes')} />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createMutation.isPending}>
              Add date
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={generateOpen} onClose={() => setGenerateOpen(false)} title="Generate repeating dates">
        <form
          onSubmit={generateForm.handleSubmit((values) => generateMutation.mutate(values))}
          noValidate
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-4">
            <FormField label="From" error={generateForm.formState.errors.startDate?.message} required>
              <DateInput {...generateForm.register('startDate')} />
            </FormField>
            <FormField label="To" error={generateForm.formState.errors.endDate?.message} required>
              <DateInput {...generateForm.register('endDate')} />
            </FormField>
          </div>
          <Controller
            control={generateForm.control}
            name="weekdays"
            render={({ field }) => (
              <MultiSelect
                legend="Days of the week"
                variant="chips"
                options={WEEKDAY_OPTIONS}
                values={field.value}
                onChange={field.onChange}
              />
            )}
          />
          {generateForm.formState.errors.weekdays && (
            <p className="text-sm text-danger">{generateForm.formState.errors.weekdays.message}</p>
          )}
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Start time" error={generateForm.formState.errors.startTime?.message} required>
              <Input type="time" {...generateForm.register('startTime')} />
            </FormField>
            <FormField label="End time" error={generateForm.formState.errors.endTime?.message} required>
              <Input type="time" {...generateForm.register('endTime')} />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Capacity" error={generateForm.formState.errors.capacity?.message} required>
              <Input type="number" min={1} {...generateForm.register('capacity')} />
            </FormField>
            <FormField
              label="Minimum attendance"
              error={generateForm.formState.errors.minAttendance?.message}
            >
              <Input type="number" min={1} {...generateForm.register('minAttendance')} />
            </FormField>
          </div>
          <Controller
            control={generateForm.control}
            name="waitlistEnabled"
            render={({ field }) => (
              <Checkbox
                id="generate-waitlist"
                label="Allow a waitlist once full"
                checked={field.value}
                onChange={(e) => field.onChange(e.target.checked)}
              />
            )}
          />
          <FormField label="Notes" error={generateForm.formState.errors.notes?.message}>
            <Textarea rows={2} {...generateForm.register('notes')} />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setGenerateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={generateMutation.isPending}>
              Generate
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={generateSummary !== null}
        onClose={() => setGenerateSummary(null)}
        title="Dates generated"
        footer={
          <Button
            onClick={() => {
              setGenerateSummary(null);
              setGenerateOpen(false);
            }}
          >
            Done
          </Button>
        }
      >
        {generateSummary && (
          <p className="text-sm text-ink">
            Created {generateSummary.created} date{generateSummary.created === 1 ? '' : 's'}.
            {generateSummary.skipped > 0 && ` Skipped ${generateSummary.skipped} that already existed.`}
          </p>
        )}
      </Modal>
    </OrgLayout>
  );
}
