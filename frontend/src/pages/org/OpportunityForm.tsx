import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { referenceApi } from '../../api/reference';
import type { OpportunityDetailsRequest, OpportunitySkill } from '../../api/opportunities';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { MultiSelect } from '../../components/ui/MultiSelect';
import { RadioGroup } from '../../components/ui/RadioGroup';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { Switch } from '../../components/ui/Switch';
import { Textarea } from '../../components/ui/Textarea';

const optionalText = (max: number) =>
  z.string().max(max, `Must be ${max} characters or fewer`).optional().or(z.literal(''));

const coordinate = (min: number, max: number) =>
  z.union([z.literal(''), z.coerce.number().min(min).max(max)]).optional();

const skillSchema = z.object({
  skill: z.string().min(1).max(120),
  required: z.boolean(),
});

export const opportunityFormSchema = z
  .object({
    title: z.string().min(1, 'Enter a title').max(200),
    summary: z.string().min(1, 'Enter a short summary').max(500),
    description: z.string().min(1, 'Enter a description'),
    whatYouWillDo: optionalText(4000),
    impactDescription: optionalText(4000),
    activityTypeIds: z.array(z.string()).min(1, 'Choose at least one activity type'),
    causeTypeIds: z.array(z.string()).min(1, 'Choose at least one cause'),
    skills: z.array(skillSchema),
    corporateFriendly: z.boolean(),
    scheduleType: z.enum(['ONE_OFF', 'RECURRING']),
    environment: z.enum(['INDOOR', 'OUTDOOR', 'MIXED', 'REMOTE']),
    physicalLevelCode: z.string().min(1, 'Choose a physical level'),
    minimumAge: z.coerce.number().int().min(0).max(120),
    under18WithAdult: z.boolean(),
    dbsRequired: z.boolean(),
    trainingRequired: z.boolean(),
    trainingDetails: optionalText(1000),
    equipmentProvided: optionalText(1000),
    whatToBring: optionalText(1000),
    whatWeProvide: optionalText(1000),
    refreshmentsInfo: optionalText(1000),
    toiletsInfo: optionalText(500),
    accessibilityInfo: optionalText(1000),
    wheelchairAccessible: z.boolean(),
    parkingInfo: optionalText(500),
    parkingAvailable: z.boolean(),
    publicTransportInfo: optionalText(500),
    publicTransportNearby: z.boolean(),
    weatherDependent: z.boolean(),
    expensesInfo: optionalText(1000),
    expensesCovered: z.boolean(),
    costType: z.enum(['FREE', 'OPTIONAL_DONATION', 'PER_PERSON', 'PER_GROUP', 'OTHER']),
    costAmount: z.union([z.literal(''), z.coerce.number().min(0)]).optional(),
    costDescription: optionalText(500),
    minGroupSize: z.coerce.number().int().min(1, 'Must be at least 1'),
    maxGroupSize: z.coerce.number().int().min(1, 'Must be at least 1'),
    minNoticeDays: z.coerce.number().int().min(0),
    contactViaPlatform: z.boolean(),
    venueName: optionalText(200),
    addressLine1: optionalText(200),
    addressLine2: optionalText(200),
    city: optionalText(120),
    postcode: optionalText(16),
    latitude: coordinate(-90, 90),
    longitude: coordinate(-180, 180),
    remote: z.boolean(),
  })
  .superRefine((values, ctx) => {
    if (values.maxGroupSize < values.minGroupSize) {
      ctx.addIssue({
        path: ['maxGroupSize'],
        code: z.ZodIssueCode.custom,
        message: 'Cannot be smaller than the minimum group size',
      });
    }

    const amount =
      values.costAmount === '' || values.costAmount === undefined ? undefined : Number(values.costAmount);
    if ((values.costType === 'PER_PERSON' || values.costType === 'PER_GROUP') && !(amount && amount > 0)) {
      ctx.addIssue({
        path: ['costAmount'],
        code: z.ZodIssueCode.custom,
        message: 'Give the amount for a per-person or per-group cost',
      });
    }
    if (values.costType === 'FREE' && amount && amount > 0) {
      ctx.addIssue({
        path: ['costAmount'],
        code: z.ZodIssueCode.custom,
        message: 'A free opportunity cannot have a cost amount',
      });
    }

    if (
      !values.remote &&
      (values.latitude === '' ||
        values.latitude === undefined ||
        values.longitude === '' ||
        values.longitude === undefined)
    ) {
      ctx.addIssue({
        path: ['latitude'],
        code: z.ZodIssueCode.custom,
        message: 'Give a latitude and longitude so this can be shown in search',
      });
    }
  });

export type OpportunityFormValues = z.infer<typeof opportunityFormSchema>;

export const FRESH_OPPORTUNITY_DEFAULTS: OpportunityFormValues = {
  title: '',
  summary: '',
  description: '',
  whatYouWillDo: '',
  impactDescription: '',
  activityTypeIds: [],
  causeTypeIds: [],
  skills: [],
  corporateFriendly: false,
  scheduleType: 'ONE_OFF',
  environment: 'OUTDOOR',
  physicalLevelCode: '',
  minimumAge: 16,
  under18WithAdult: false,
  dbsRequired: false,
  trainingRequired: false,
  trainingDetails: '',
  equipmentProvided: '',
  whatToBring: '',
  whatWeProvide: '',
  refreshmentsInfo: '',
  toiletsInfo: '',
  accessibilityInfo: '',
  wheelchairAccessible: false,
  parkingInfo: '',
  parkingAvailable: false,
  publicTransportInfo: '',
  publicTransportNearby: false,
  weatherDependent: false,
  expensesInfo: '',
  expensesCovered: false,
  costType: 'FREE',
  costAmount: '',
  costDescription: '',
  minGroupSize: 1,
  maxGroupSize: 10,
  minNoticeDays: 2,
  contactViaPlatform: true,
  venueName: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  postcode: '',
  latitude: '',
  longitude: '',
  remote: false,
};

export function toOpportunityDetailsRequest(values: OpportunityFormValues): OpportunityDetailsRequest {
  const toUndefined = (value: string) => value || undefined;
  return {
    title: values.title,
    summary: values.summary,
    description: values.description,
    whatYouWillDo: toUndefined(values.whatYouWillDo ?? ''),
    impactDescription: toUndefined(values.impactDescription ?? ''),
    activityTypeIds: values.activityTypeIds,
    causeTypeIds: values.causeTypeIds,
    skills: values.skills as OpportunitySkill[],
    corporateFriendly: values.corporateFriendly,
    scheduleType: values.scheduleType,
    environment: values.environment,
    physicalLevelCode: values.physicalLevelCode,
    minimumAge: values.minimumAge,
    under18WithAdult: values.under18WithAdult,
    dbsRequired: values.dbsRequired,
    trainingRequired: values.trainingRequired,
    trainingDetails: toUndefined(values.trainingDetails ?? ''),
    equipmentProvided: toUndefined(values.equipmentProvided ?? ''),
    whatToBring: toUndefined(values.whatToBring ?? ''),
    whatWeProvide: toUndefined(values.whatWeProvide ?? ''),
    refreshmentsInfo: toUndefined(values.refreshmentsInfo ?? ''),
    toiletsInfo: toUndefined(values.toiletsInfo ?? ''),
    accessibilityInfo: toUndefined(values.accessibilityInfo ?? ''),
    wheelchairAccessible: values.wheelchairAccessible,
    parkingInfo: toUndefined(values.parkingInfo ?? ''),
    parkingAvailable: values.parkingAvailable,
    publicTransportInfo: toUndefined(values.publicTransportInfo ?? ''),
    publicTransportNearby: values.publicTransportNearby,
    weatherDependent: values.weatherDependent,
    expensesInfo: toUndefined(values.expensesInfo ?? ''),
    expensesCovered: values.expensesCovered,
    costType: values.costType,
    costAmount:
      values.costAmount === '' || values.costAmount === undefined ? undefined : Number(values.costAmount),
    costDescription: toUndefined(values.costDescription ?? ''),
    minGroupSize: values.minGroupSize,
    maxGroupSize: values.maxGroupSize,
    minNoticeDays: values.minNoticeDays,
    contactViaPlatform: values.contactViaPlatform,
    venueName: toUndefined(values.venueName ?? ''),
    addressLine1: toUndefined(values.addressLine1 ?? ''),
    addressLine2: toUndefined(values.addressLine2 ?? ''),
    city: toUndefined(values.city ?? ''),
    postcode: toUndefined(values.postcode ?? ''),
    latitude: values.latitude === '' || values.latitude === undefined ? undefined : Number(values.latitude),
    longitude:
      values.longitude === '' || values.longitude === undefined ? undefined : Number(values.longitude),
    remote: values.remote,
  };
}

export interface OpportunityFormProps {
  defaultValues: OpportunityFormValues;
  onSave: (details: OpportunityDetailsRequest) => Promise<void>;
  submitLabel: string;
  submitting: boolean;
  /** True when saving an approved (or needs-reconfirmation) opportunity: a material change sends it back for review. */
  warnBeforeSave?: boolean;
  serverError?: string;
}

const SCHEDULE_OPTIONS = [
  { value: 'ONE_OFF', label: 'One-off' },
  { value: 'RECURRING', label: 'Recurring' },
];

const COST_TYPE_OPTIONS: Record<string, string> = {
  FREE: 'Free',
  OPTIONAL_DONATION: 'Optional donation',
  PER_PERSON: 'Per person',
  PER_GROUP: 'Per group',
  OTHER: 'Other',
};

export function OpportunityForm({
  defaultValues,
  onSave,
  submitLabel,
  submitting,
  warnBeforeSave = false,
  serverError,
}: OpportunityFormProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingDetails, setPendingDetails] = useState<OpportunityDetailsRequest | null>(null);
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillRequired, setNewSkillRequired] = useState<'required' | 'optional'>('required');

  const referenceQuery = useQuery({ queryKey: ['reference', 'all'], queryFn: referenceApi.all });

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<OpportunityFormValues>({ resolver: zodResolver(opportunityFormSchema), defaultValues });

  const {
    fields: skillFields,
    append: appendSkill,
    remove: removeSkill,
  } = useFieldArray({ control, name: 'skills' });

  const remote = watch('remote');
  const costType = watch('costType');

  function handleRemoteChange(checked: boolean) {
    setValue('remote', checked);
    setValue('environment', checked ? 'REMOTE' : 'OUTDOOR', { shouldValidate: true });
    if (checked) {
      setValue('latitude', '');
      setValue('longitude', '');
    }
  }

  function addSkill() {
    const name = newSkillName.trim();
    if (!name) return;
    appendSkill({ skill: name, required: newSkillRequired === 'required' });
    setNewSkillName('');
  }

  function submit(values: OpportunityFormValues) {
    const details = toOpportunityDetailsRequest(values);
    if (warnBeforeSave) {
      setPendingDetails(details);
      setConfirmOpen(true);
      return;
    }
    void onSave(details);
  }

  if (referenceQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  if (referenceQuery.isError || !referenceQuery.data) {
    return (
      <Alert variant="error">
        We couldn't load reference data needed for this form. Please reload the page.
      </Alert>
    );
  }

  const { activityTypes, causeTypes, physicalLevels } = referenceQuery.data;

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="space-y-8">
      {serverError && <Alert variant="error">{serverError}</Alert>}

      <Card className="space-y-5">
        <h2 className="text-base font-semibold text-ink">The basics</h2>
        <FormField label="Title" error={errors.title?.message} required>
          <Input {...register('title')} />
        </FormField>
        <FormField
          label="Summary"
          error={errors.summary?.message}
          description="A one or two sentence hook shown on cards."
          required
        >
          <Textarea rows={2} {...register('summary')} />
        </FormField>
        <FormField label="Full description" error={errors.description?.message} required>
          <Textarea rows={6} {...register('description')} />
        </FormField>
        <FormField label="What volunteers will do" error={errors.whatYouWillDo?.message}>
          <Textarea rows={4} {...register('whatYouWillDo')} />
        </FormField>
        <FormField label="The impact this makes" error={errors.impactDescription?.message}>
          <Textarea rows={3} {...register('impactDescription')} />
        </FormField>
        <Controller
          control={control}
          name="corporateFriendly"
          render={({ field }) => (
            <Switch
              checked={field.value}
              onChange={field.onChange}
              label="Suitable for corporate volunteering teams"
            />
          )}
        />
      </Card>

      <Card className="space-y-5">
        <h2 className="text-base font-semibold text-ink">Activities, causes and skills</h2>
        <Controller
          control={control}
          name="activityTypeIds"
          render={({ field }) => (
            <MultiSelect
              legend="Activity types"
              variant="chips"
              options={activityTypes.map((activity) => ({ value: activity.id, label: activity.label }))}
              values={field.value}
              onChange={field.onChange}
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
              variant="chips"
              options={causeTypes.map((cause) => ({ value: cause.id, label: cause.label }))}
              values={field.value}
              onChange={field.onChange}
            />
          )}
        />
        {errors.causeTypeIds && <p className="text-sm text-danger">{errors.causeTypeIds.message}</p>}

        <div>
          <p className="mb-2 text-sm font-medium text-ink">Skills</p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1">
              <FormField label="Skill" htmlFor="new-skill-name">
                <Input
                  id="new-skill-name"
                  value={newSkillName}
                  onChange={(event) => setNewSkillName(event.target.value)}
                  placeholder="e.g. First aid"
                />
              </FormField>
            </div>
            <RadioGroup
              name="new-skill-kind"
              legend="Skill type"
              orientation="horizontal"
              value={newSkillRequired}
              onChange={(value) => setNewSkillRequired(value as 'required' | 'optional')}
              options={[
                { value: 'required', label: 'Required' },
                { value: 'optional', label: 'Optional' },
              ]}
            />
            <Button type="button" variant="secondary" onClick={addSkill}>
              Add skill
            </Button>
          </div>
          {skillFields.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {skillFields.map((field, index) => (
                <li key={field.id}>
                  <Badge tone={field.required ? 'accent' : 'neutral'} className="gap-1.5">
                    {field.skill} &middot; {field.required ? 'required' : 'optional'}
                    <button
                      type="button"
                      onClick={() => removeSkill(index)}
                      aria-label={`Remove skill ${field.skill}`}
                      className="ml-1"
                    >
                      &times;
                    </button>
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <Card className="space-y-5">
        <h2 className="text-base font-semibold text-ink">Schedule and demands</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <Controller
            control={control}
            name="scheduleType"
            render={({ field }) => (
              <RadioGroup
                name="scheduleType"
                legend="Schedule"
                options={SCHEDULE_OPTIONS}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
          <FormField label="Physical level" error={errors.physicalLevelCode?.message} required>
            <Select {...register('physicalLevelCode')}>
              <option value="">Choose a level</option>
              {physicalLevels.map((level) => (
                <option key={level.code} value={level.code}>
                  {level.label}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label="Minimum age" error={errors.minimumAge?.message} required>
            <Input type="number" min={0} max={120} {...register('minimumAge')} />
          </FormField>
          <FormField label="Minimum notice (days)" error={errors.minNoticeDays?.message} required>
            <Input type="number" min={0} {...register('minNoticeDays')} />
          </FormField>
          <FormField label="Minimum group size" error={errors.minGroupSize?.message} required>
            <Input type="number" min={1} {...register('minGroupSize')} />
          </FormField>
          <FormField label="Maximum group size" error={errors.maxGroupSize?.message} required>
            <Input type="number" min={1} {...register('maxGroupSize')} />
          </FormField>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Controller
            control={control}
            name="under18WithAdult"
            render={({ field }) => (
              <Switch
                checked={field.value}
                onChange={field.onChange}
                label="Under-18s must attend with an adult"
              />
            )}
          />
          <Controller
            control={control}
            name="dbsRequired"
            render={({ field }) => (
              <Switch checked={field.value} onChange={field.onChange} label="DBS check required" />
            )}
          />
          <Controller
            control={control}
            name="trainingRequired"
            render={({ field }) => (
              <Switch checked={field.value} onChange={field.onChange} label="Training required" />
            )}
          />
          <Controller
            control={control}
            name="weatherDependent"
            render={({ field }) => (
              <Switch checked={field.value} onChange={field.onChange} label="Weather dependent" />
            )}
          />
        </div>
        {watch('trainingRequired') && (
          <FormField label="Training details" error={errors.trainingDetails?.message}>
            <Textarea rows={3} {...register('trainingDetails')} />
          </FormField>
        )}
      </Card>

      <Card className="space-y-5">
        <h2 className="text-base font-semibold text-ink">What to expect</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label="Equipment provided" error={errors.equipmentProvided?.message}>
            <Textarea rows={2} {...register('equipmentProvided')} />
          </FormField>
          <FormField label="What to bring" error={errors.whatToBring?.message}>
            <Textarea rows={2} {...register('whatToBring')} />
          </FormField>
          <FormField label="What we provide" error={errors.whatWeProvide?.message}>
            <Textarea rows={2} {...register('whatWeProvide')} />
          </FormField>
          <FormField label="Refreshments" error={errors.refreshmentsInfo?.message}>
            <Textarea rows={2} {...register('refreshmentsInfo')} />
          </FormField>
          <FormField label="Toilets" error={errors.toiletsInfo?.message}>
            <Textarea rows={2} {...register('toiletsInfo')} />
          </FormField>
          <FormField label="Accessibility" error={errors.accessibilityInfo?.message}>
            <Textarea rows={2} {...register('accessibilityInfo')} />
          </FormField>
        </div>
        <Controller
          control={control}
          name="wheelchairAccessible"
          render={({ field }) => (
            <Switch checked={field.value} onChange={field.onChange} label="Wheelchair accessible" />
          )}
        />
      </Card>

      <Card className="space-y-5">
        <h2 className="text-base font-semibold text-ink">Getting there</h2>
        <Controller
          control={control}
          name="remote"
          render={({ field }) => (
            <Switch
              checked={field.value}
              onChange={handleRemoteChange}
              label="This opportunity is fully remote"
            />
          )}
        />

        {!remote && (
          <>
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField label="Venue name" error={errors.venueName?.message}>
                <Input {...register('venueName')} />
              </FormField>
              <FormField label="Address line 1" error={errors.addressLine1?.message}>
                <Input {...register('addressLine1')} />
              </FormField>
              <FormField label="Address line 2" error={errors.addressLine2?.message}>
                <Input {...register('addressLine2')} />
              </FormField>
              <FormField label="City" error={errors.city?.message}>
                <Input {...register('city')} />
              </FormField>
              <FormField label="Postcode" error={errors.postcode?.message}>
                <Input {...register('postcode')} />
              </FormField>
              <FormField label="Environment" error={errors.environment?.message} required>
                <Select {...register('environment')}>
                  <option value="INDOOR">Indoor</option>
                  <option value="OUTDOOR">Outdoor</option>
                  <option value="MIXED">Mixed</option>
                </Select>
              </FormField>
              <FormField
                label="Latitude"
                error={errors.latitude?.message}
                required
                description="Needed so this shows up in map and distance search."
              >
                <Input type="number" step="any" {...register('latitude')} />
              </FormField>
              <FormField label="Longitude" error={errors.longitude?.message} required>
                <Input type="number" step="any" {...register('longitude')} />
              </FormField>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Controller
                  control={control}
                  name="parkingAvailable"
                  render={({ field }) => (
                    <Switch checked={field.value} onChange={field.onChange} label="Parking available" />
                  )}
                />
                {watch('parkingAvailable') && (
                  <Input placeholder="Parking details" {...register('parkingInfo')} />
                )}
              </div>
              <div className="space-y-2">
                <Controller
                  control={control}
                  name="publicTransportNearby"
                  render={({ field }) => (
                    <Switch checked={field.value} onChange={field.onChange} label="Public transport nearby" />
                  )}
                />
                {watch('publicTransportNearby') && (
                  <Input placeholder="Public transport details" {...register('publicTransportInfo')} />
                )}
              </div>
            </div>
          </>
        )}
      </Card>

      <Card className="space-y-5">
        <h2 className="text-base font-semibold text-ink">Cost and expenses</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label="Cost type" error={errors.costType?.message} required>
            <Select {...register('costType')}>
              {Object.entries(COST_TYPE_OPTIONS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>
          {costType !== 'FREE' && (
            <FormField
              label="Amount (GBP)"
              error={errors.costAmount?.message}
              required={costType === 'PER_PERSON' || costType === 'PER_GROUP'}
            >
              <Input type="number" min={0} step="0.01" {...register('costAmount')} />
            </FormField>
          )}
        </div>
        {costType !== 'FREE' && (
          <FormField label="Cost description" error={errors.costDescription?.message}>
            <Textarea rows={2} {...register('costDescription')} />
          </FormField>
        )}
        <Controller
          control={control}
          name="expensesCovered"
          render={({ field }) => (
            <Switch checked={field.value} onChange={field.onChange} label="Out-of-pocket expenses covered" />
          )}
        />
        {watch('expensesCovered') && (
          <FormField label="Expenses details" error={errors.expensesInfo?.message}>
            <Textarea rows={2} {...register('expensesInfo')} />
          </FormField>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-ink">Contact</h2>
        <Controller
          control={control}
          name="contactViaPlatform"
          render={({ field }) => (
            <Switch
              checked={field.value}
              onChange={field.onChange}
              label="Volunteers contact you through GiveDay messaging"
            />
          )}
        />
      </Card>

      <div className="flex justify-end">
        <Button type="submit" size="lg" loading={submitting}>
          {submitLabel}
        </Button>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="This opportunity is already approved"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={submitting}
              onClick={async () => {
                if (pendingDetails) await onSave(pendingDetails);
                setConfirmOpen(false);
              }}
            >
              Save anyway
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-muted">
          Changing material details (like the title, location, cost or group size) will send this opportunity
          back for approval and remove it from search until a reviewer approves it again. Minor wording
          changes will not.
        </p>
      </Modal>
    </form>
  );
}
