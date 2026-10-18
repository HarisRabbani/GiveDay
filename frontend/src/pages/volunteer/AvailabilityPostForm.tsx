import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import type { AvailabilityPostRequest, AvailabilityPostResponse } from '../../api/availabilityPosts';
import { applyServerErrorsToForm } from '../../api/errors';
import { referenceApi } from '../../api/reference';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DateInput } from '../../components/ui/DateInput';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { MultiSelect } from '../../components/ui/MultiSelect';
import { NumberStepper } from '../../components/ui/NumberStepper';
import { RadioGroup } from '../../components/ui/RadioGroup';
import { Skeleton } from '../../components/ui/Skeleton';
import { Textarea } from '../../components/ui/Textarea';

const WEEKDAY_OPTIONS = [
  { value: '1', label: 'Mon' },
  { value: '2', label: 'Tue' },
  { value: '3', label: 'Wed' },
  { value: '4', label: 'Thu' },
  { value: '5', label: 'Fri' },
  { value: '6', label: 'Sat' },
  { value: '7', label: 'Sun' },
];

export const availabilityPostSchema = z
  .object({
    postType: z.enum(['INDIVIDUAL', 'TEAM']),
    companyName: z.string().max(200).optional().or(z.literal('')),
    teamName: z.string().max(200).optional().or(z.literal('')),
    volunteerCount: z.number().min(1).max(500),
    locationLabel: z.string().min(1, 'Enter a location').max(120),
    postcodeArea: z.string().max(12).optional().or(z.literal('')),
    travelRadiusKm: z.number().min(1).max(500),
    availableFrom: z.string().min(1, 'Choose a start date'),
    availableTo: z.string().min(1, 'Choose an end date'),
    weekdays: z.array(z.string()).min(1, 'Choose at least one day of the week'),
    earliestStartTime: z.string().optional().or(z.literal('')),
    latestFinishTime: z.string().optional().or(z.literal('')),
    transportNotes: z.string().max(1000).optional().or(z.literal('')),
    budgetPreference: z.enum(['ANY', 'FREE_ONLY', 'WILLING_TO_PAY']),
    environmentPreference: z.enum(['ANY', 'INDOOR', 'OUTDOOR', 'MIXED', 'REMOTE']),
    physicalPreference: z.enum(['ANY', 'LIGHT', 'MODERATE', 'DEMANDING']),
    introduction: z.string().max(2000).optional().or(z.literal('')),
    contactPreference: z.enum(['PLATFORM', 'PLATFORM_THEN_EMAIL']),
    expiresAt: z.string().min(1, 'Choose an expiry date'),
    activityTypeIds: z.array(z.string()).min(1, 'Choose at least one activity type'),
    causeTypeIds: z.array(z.string()),
    skills: z.string().max(1000).optional().or(z.literal('')),
  })
  .refine((values) => values.availableTo >= values.availableFrom, {
    message: 'The end date must be on or after the start date',
    path: ['availableTo'],
  });

export type AvailabilityPostFormValues = z.infer<typeof availabilityPostSchema>;

function toFormValues(post: AvailabilityPostResponse): AvailabilityPostFormValues {
  return {
    postType: post.postType,
    companyName: post.companyName ?? '',
    teamName: post.teamName ?? '',
    volunteerCount: post.volunteerCount || 1,
    locationLabel: post.locationLabel,
    postcodeArea: post.postcodeArea ?? '',
    travelRadiusKm: post.travelRadiusKm ?? 10,
    availableFrom: post.availableFrom,
    availableTo: post.availableTo,
    weekdays: post.weekdays.map(String),
    earliestStartTime: post.earliestStartTime?.slice(0, 5) ?? '',
    latestFinishTime: post.latestFinishTime?.slice(0, 5) ?? '',
    transportNotes: post.transportNotes ?? '',
    budgetPreference: post.budgetPreference,
    environmentPreference: post.environmentPreference,
    physicalPreference: post.physicalPreference,
    introduction: post.introduction ?? '',
    contactPreference: post.contactPreference,
    expiresAt: post.expiresAt,
    activityTypeIds: post.activityTypes.map((a) => a.id),
    causeTypeIds: post.causeTypes.map((c) => c.id),
    skills: post.skills.join(', '),
  };
}

export function toAvailabilityPostRequest(values: AvailabilityPostFormValues): AvailabilityPostRequest {
  return {
    postType: values.postType,
    companyName: values.postType === 'TEAM' ? values.companyName || undefined : undefined,
    teamName: values.postType === 'TEAM' ? values.teamName || undefined : undefined,
    volunteerCount: values.volunteerCount,
    locationLabel: values.locationLabel,
    postcodeArea: values.postcodeArea || undefined,
    travelRadiusKm: values.travelRadiusKm,
    availableFrom: values.availableFrom,
    availableTo: values.availableTo,
    weekdays: values.weekdays.map(Number),
    earliestStartTime: values.earliestStartTime ? `${values.earliestStartTime}:00` : undefined,
    latestFinishTime: values.latestFinishTime ? `${values.latestFinishTime}:00` : undefined,
    transportNotes: values.transportNotes || undefined,
    budgetPreference: values.budgetPreference,
    environmentPreference: values.environmentPreference,
    physicalPreference: values.physicalPreference,
    introduction: values.introduction || undefined,
    contactPreference: values.contactPreference,
    expiresAt: values.expiresAt,
    activityTypeIds: values.activityTypeIds,
    causeTypeIds: values.causeTypeIds,
    skills: values.skills
      ? values.skills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
  };
}

const DEFAULT_VALUES: AvailabilityPostFormValues = {
  postType: 'INDIVIDUAL',
  companyName: '',
  teamName: '',
  volunteerCount: 1,
  locationLabel: '',
  postcodeArea: '',
  travelRadiusKm: 15,
  availableFrom: '',
  availableTo: '',
  weekdays: [],
  earliestStartTime: '',
  latestFinishTime: '',
  transportNotes: '',
  budgetPreference: 'ANY',
  environmentPreference: 'ANY',
  physicalPreference: 'ANY',
  introduction: '',
  contactPreference: 'PLATFORM',
  expiresAt: '',
  activityTypeIds: [],
  causeTypeIds: [],
  skills: '',
};

export interface AvailabilityPostFormProps {
  initial?: AvailabilityPostResponse;
  submitLabel: string;
  onSubmit: (request: AvailabilityPostRequest) => Promise<unknown>;
}

/** The full create/edit form for a volunteer's availability post, shared by the New and Edit pages. */
export function AvailabilityPostForm({ initial, submitLabel, onSubmit }: AvailabilityPostFormProps) {
  const referenceQuery = useQuery({ queryKey: ['reference', 'all'], queryFn: referenceApi.all });

  const {
    register,
    handleSubmit,
    control,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<AvailabilityPostFormValues>({
    resolver: zodResolver(availabilityPostSchema),
    defaultValues: initial ? toFormValues(initial) : DEFAULT_VALUES,
  });

  const postType = watch('postType');

  if (referenceQuery.isLoading) {
    return <Skeleton className="h-96" />;
  }

  if (referenceQuery.isError || !referenceQuery.data) {
    return (
      <ErrorState
        description="We couldn't load activity and cause types."
        onRetry={() => referenceQuery.refetch()}
      />
    );
  }

  const activityOptions = referenceQuery.data.activityTypes.map((a) => ({ value: a.id, label: a.label }));
  const causeOptions = referenceQuery.data.causeTypes.map((c) => ({ value: c.id, label: c.label }));

  async function submit(values: AvailabilityPostFormValues) {
    try {
      await onSubmit(toAvailabilityPostRequest(values));
    } catch (error) {
      applyServerErrorsToForm(error, setError);
    }
  }

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="space-y-6">
      {errors.root && <Alert variant="error">{errors.root.message}</Alert>}

      <Card className="space-y-4">
        <h2 className="text-base font-semibold text-ink">Who's available</h2>
        <Controller
          control={control}
          name="postType"
          render={({ field }) => (
            <RadioGroup
              name="postType"
              legend="Who is this for?"
              orientation="horizontal"
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: 'INDIVIDUAL', label: 'Just me' },
                { value: 'TEAM', label: 'A team or workplace group' },
              ]}
            />
          )}
        />
        {postType === 'TEAM' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Company or organisation name" error={errors.companyName?.message}>
              <Input {...register('companyName')} />
            </FormField>
            <FormField label="Team name" error={errors.teamName?.message}>
              <Input {...register('teamName')} />
            </FormField>
          </div>
        )}
        <Controller
          control={control}
          name="volunteerCount"
          render={({ field }) => (
            <div className="max-w-xs">
              <NumberStepper
                label="Number of volunteers"
                value={field.value}
                onChange={field.onChange}
                min={1}
                max={500}
              />
            </div>
          )}
        />
      </Card>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold text-ink">Location</h2>
        <p className="text-sm text-ink-muted">
          Only a general area is ever shown to organisations. Your home address is never published.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Location"
            error={errors.locationLabel?.message}
            required
            description="A town or city, e.g. “Manchester”."
          >
            <Input {...register('locationLabel')} />
          </FormField>
          <FormField
            label="Postcode area"
            error={errors.postcodeArea?.message}
            description="Just the outward part, e.g. “M1”."
          >
            <Input {...register('postcodeArea')} />
          </FormField>
        </div>
        <Controller
          control={control}
          name="travelRadiusKm"
          render={({ field }) => (
            <div className="max-w-xs">
              <NumberStepper
                label="Willing to travel (km)"
                value={field.value}
                onChange={field.onChange}
                min={1}
                max={500}
              />
            </div>
          )}
        />
      </Card>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold text-ink">When you're free</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Available from" error={errors.availableFrom?.message} required>
            <DateInput {...register('availableFrom')} />
          </FormField>
          <FormField label="Available to" error={errors.availableTo?.message} required>
            <DateInput {...register('availableTo')} />
          </FormField>
        </div>
        <Controller
          control={control}
          name="weekdays"
          render={({ field }) => (
            <MultiSelect
              legend="Days of the week"
              options={WEEKDAY_OPTIONS}
              values={field.value}
              onChange={field.onChange}
              variant="chips"
            />
          )}
        />
        {errors.weekdays && <p className="text-sm text-danger">{errors.weekdays.message}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Earliest start time" error={errors.earliestStartTime?.message}>
            <Input type="time" {...register('earliestStartTime')} />
          </FormField>
          <FormField label="Latest finish time" error={errors.latestFinishTime?.message}>
            <Input type="time" {...register('latestFinishTime')} />
          </FormField>
        </div>
        <FormField
          label="Expires on"
          error={errors.expiresAt?.message}
          required
          description="The post is automatically archived after this date."
        >
          <DateInput {...register('expiresAt')} />
        </FormField>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold text-ink">What you'd like to do</h2>
        <Controller
          control={control}
          name="activityTypeIds"
          render={({ field }) => (
            <MultiSelect
              legend="Preferred activities"
              options={activityOptions}
              values={field.value}
              onChange={field.onChange}
              variant="chips"
            />
          )}
        />
        {errors.activityTypeIds && <p className="text-sm text-danger">{errors.activityTypeIds.message}</p>}
        <Controller
          control={control}
          name="causeTypeIds"
          render={({ field }) => (
            <MultiSelect
              legend="Causes"
              options={causeOptions}
              values={field.value}
              onChange={field.onChange}
              variant="chips"
            />
          )}
        />
        <FormField
          label="Skills"
          error={errors.skills?.message}
          description="Comma-separated, e.g. “first aid, driving, food hygiene”."
        >
          <Textarea rows={2} {...register('skills')} />
        </FormField>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold text-ink">Preferences</h2>
        <Controller
          control={control}
          name="budgetPreference"
          render={({ field }) => (
            <RadioGroup
              name="budgetPreference"
              legend="Budget"
              orientation="horizontal"
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: 'ANY', label: 'No preference' },
                { value: 'FREE_ONLY', label: 'Free only' },
                { value: 'WILLING_TO_PAY', label: 'Willing to pay' },
              ]}
            />
          )}
        />
        <Controller
          control={control}
          name="environmentPreference"
          render={({ field }) => (
            <RadioGroup
              name="environmentPreference"
              legend="Environment"
              orientation="horizontal"
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: 'ANY', label: 'No preference' },
                { value: 'INDOOR', label: 'Indoor' },
                { value: 'OUTDOOR', label: 'Outdoor' },
                { value: 'MIXED', label: 'Mixed' },
                { value: 'REMOTE', label: 'Remote' },
              ]}
            />
          )}
        />
        <Controller
          control={control}
          name="physicalPreference"
          render={({ field }) => (
            <RadioGroup
              name="physicalPreference"
              legend="Physical activity level"
              orientation="horizontal"
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: 'ANY', label: 'No preference' },
                { value: 'LIGHT', label: 'Light' },
                { value: 'MODERATE', label: 'Moderate' },
                { value: 'DEMANDING', label: 'Demanding' },
              ]}
            />
          )}
        />
        <FormField
          label="Transport notes"
          error={errors.transportNotes?.message}
          description="E.g. whether you can drive, or need to be near public transport."
        >
          <Textarea rows={2} {...register('transportNotes')} />
        </FormField>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold text-ink">Introduce yourself</h2>
        <FormField
          label="Introduction"
          error={errors.introduction?.message}
          description="Shown to organisations alongside your post."
        >
          <Textarea rows={4} {...register('introduction')} />
        </FormField>
        <Controller
          control={control}
          name="contactPreference"
          render={({ field }) => (
            <RadioGroup
              name="contactPreference"
              legend="How should organisations get in touch?"
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: 'PLATFORM', label: 'Only through GiveDay messages' },
                { value: 'PLATFORM_THEN_EMAIL', label: 'Through GiveDay first, then email if urgent' },
              ]}
            />
          )}
        />
      </Card>

      <div className="flex justify-end">
        <Button type="submit" loading={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
