import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { applyServerErrorsToForm } from '../../api/errors';
import { mediaApi } from '../../api/media';
import { organisationsApi, type UpdateOrganisationRequest } from '../../api/organisations';
import type { OrganisationType } from '../../api/types';
import { Alert } from '../../components/ui/Alert';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { Switch } from '../../components/ui/Switch';
import { Textarea } from '../../components/ui/Textarea';
import { useToast } from '../../components/ui/Toast';
import { OrgLayout } from './OrgLayout';

const ORGANISATION_TYPE_LABELS: Record<OrganisationType, string> = {
  CHARITY: 'Registered charity',
  COMMUNITY_GROUP: 'Community group',
  SOCIAL_ENTERPRISE: 'Social enterprise',
  CIC: 'Community interest company (CIC)',
  PUBLIC_SECTOR: 'Public sector body',
  OTHER: 'Other',
};

const optionalText = (max: number) =>
  z.string().max(max, `Must be ${max} characters or fewer`).optional().or(z.literal(''));

const optionalCoordinate = (min: number, max: number) =>
  z
    .union([
      z.literal(''),
      z.coerce
        .number()
        .min(min, `Must be between ${min} and ${max}`)
        .max(max, `Must be between ${min} and ${max}`),
    ])
    .optional();

const schema = z.object({
  name: z.string().min(1, 'Enter an organisation name').max(200),
  description: optionalText(4000),
  website: optionalText(500),
  organisationType: z.enum([
    'CHARITY',
    'COMMUNITY_GROUP',
    'SOCIAL_ENTERPRISE',
    'CIC',
    'PUBLIC_SECTOR',
    'OTHER',
  ]),
  charityNumber: optionalText(64),
  publicEmail: z.union([z.literal(''), z.string().email('Enter a valid email address')]),
  publicTelephone: optionalText(40),
  showPublicEmail: z.boolean(),
  showPublicTelephone: z.boolean(),
  addressLine1: optionalText(200),
  addressLine2: optionalText(200),
  city: optionalText(120),
  postcode: optionalText(16),
  latitude: optionalCoordinate(-90, 90),
  longitude: optionalCoordinate(-180, 180),
});

type FormValues = z.infer<typeof schema>;

function toFormValues(organisation: {
  name: string;
  description: string | null;
  website: string | null;
  organisationType: OrganisationType;
  charityNumber: string | null;
  publicEmail: string | null;
  publicTelephone: string | null;
  showPublicEmail: boolean;
  showPublicTelephone: boolean;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  postcode: string | null;
  latitude: number | null;
  longitude: number | null;
}): FormValues {
  return {
    name: organisation.name,
    description: organisation.description ?? '',
    website: organisation.website ?? '',
    organisationType: organisation.organisationType,
    charityNumber: organisation.charityNumber ?? '',
    publicEmail: organisation.publicEmail ?? '',
    publicTelephone: organisation.publicTelephone ?? '',
    showPublicEmail: organisation.showPublicEmail,
    showPublicTelephone: organisation.showPublicTelephone,
    addressLine1: organisation.addressLine1 ?? '',
    addressLine2: organisation.addressLine2 ?? '',
    city: organisation.city ?? '',
    postcode: organisation.postcode ?? '',
    latitude: organisation.latitude ?? '',
    longitude: organisation.longitude ?? '',
  };
}

function toRequest(values: FormValues): UpdateOrganisationRequest {
  return {
    name: values.name,
    description: values.description || undefined,
    website: values.website || undefined,
    organisationType: values.organisationType as OrganisationType,
    charityNumber: values.charityNumber || undefined,
    publicEmail: values.publicEmail || undefined,
    publicTelephone: values.publicTelephone || undefined,
    showPublicEmail: values.showPublicEmail,
    showPublicTelephone: values.showPublicTelephone,
    addressLine1: values.addressLine1 || undefined,
    addressLine2: values.addressLine2 || undefined,
    city: values.city || undefined,
    postcode: values.postcode || undefined,
    latitude: values.latitude === '' || values.latitude === undefined ? undefined : Number(values.latitude),
    longitude:
      values.longitude === '' || values.longitude === undefined ? undefined : Number(values.longitude),
  };
}

export default function OrgProfile() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const organisationQuery = useQuery({
    queryKey: ['organisation', orgId],
    queryFn: () => organisationsApi.get(orgId),
    enabled: Boolean(orgId),
  });

  const logoMediaId = organisationQuery.data?.logoMediaId ?? null;
  const logoUrl = logoMediaId ? mediaApi.fileUrl(logoMediaId) : undefined;

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (organisationQuery.data) {
      reset(toFormValues(organisationQuery.data));
    }
  }, [organisationQuery.data, reset]);

  const updateMutation = useMutation({
    mutationFn: (values: FormValues) => organisationsApi.update(orgId, toRequest(values)),
    onSuccess: (updated) => {
      queryClient.setQueryData(['organisation', orgId], updated);
      reset(toFormValues(updated));
      showToast({ title: 'Profile updated', variant: 'success' });
    },
    onError: (error) => applyServerErrorsToForm(error, setError),
  });

  function onSubmit(values: FormValues) {
    updateMutation.mutate(values);
  }

  return (
    <OrgLayout
      title="Organisation profile"
      description="How your organisation appears to volunteers and the public."
    >
      {organisationQuery.isLoading && (
        <div className="space-y-4">
          <Skeleton className="h-10" />
          <Skeleton className="h-32" />
          <Skeleton className="h-10" />
        </div>
      )}

      {organisationQuery.isError && (
        <ErrorState
          description="We couldn't load your organisation's profile."
          onRetry={() => organisationQuery.refetch()}
        />
      )}

      {organisationQuery.data && (
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-8">
          {errors.root && <Alert variant="error">{errors.root.message}</Alert>}

          <Card>
            <div className="flex items-center gap-4">
              <Avatar name={organisationQuery.data.name} src={logoUrl} size="lg" />
              <div>
                <p className="text-sm font-medium text-ink">Logo</p>
                <p className="text-sm text-ink-muted">
                  Upload and set your logo from the{' '}
                  <a href={`/org/${orgId}/media`} className="font-medium text-accent hover:underline">
                    media library
                  </a>
                  .
                </p>
              </div>
            </div>
          </Card>

          <Card className="space-y-5">
            <h2 className="text-base font-semibold text-ink">About</h2>
            <FormField label="Organisation name" error={errors.name?.message} required>
              <Input {...register('name')} />
            </FormField>
            <FormField
              label="Description"
              error={errors.description?.message}
              description="Shown on your public profile."
            >
              <Textarea rows={5} {...register('description')} />
            </FormField>
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField label="Website" error={errors.website?.message}>
                <Input type="url" placeholder="https://" {...register('website')} />
              </FormField>
              <FormField label="Organisation type" error={errors.organisationType?.message} required>
                <Select {...register('organisationType')}>
                  {Object.entries(ORGANISATION_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            <FormField
              label="Charity or registration number"
              error={errors.charityNumber?.message}
              description="Helps our review team verify your organisation."
            >
              <Input {...register('charityNumber')} />
            </FormField>
          </Card>

          <Card className="space-y-5">
            <h2 className="text-base font-semibold text-ink">Public contact details</h2>
            <p className="text-sm text-ink-muted">
              These are only shown on your public profile if you switch them on below. Volunteers can
              otherwise always reach you through GiveDay's messaging.
            </p>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <FormField label="Public email address" error={errors.publicEmail?.message}>
                  <Input type="email" {...register('publicEmail')} />
                </FormField>
                <Controller
                  control={control}
                  name="showPublicEmail"
                  render={({ field }) => (
                    <Switch
                      checked={field.value}
                      onChange={field.onChange}
                      label="Show this email address publicly"
                    />
                  )}
                />
              </div>
              <div className="space-y-2">
                <FormField label="Public telephone number" error={errors.publicTelephone?.message}>
                  <Input type="tel" {...register('publicTelephone')} />
                </FormField>
                <Controller
                  control={control}
                  name="showPublicTelephone"
                  render={({ field }) => (
                    <Switch
                      checked={field.value}
                      onChange={field.onChange}
                      label="Show this telephone number publicly"
                    />
                  )}
                />
              </div>
            </div>
          </Card>

          <Card className="space-y-5">
            <h2 className="text-base font-semibold text-ink">Address</h2>
            <div className="grid gap-5 sm:grid-cols-2">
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
              <FormField
                label="Latitude"
                error={errors.latitude?.message}
                description="Used to show your organisation on the map."
              >
                <Input type="number" step="any" {...register('latitude')} />
              </FormField>
              <FormField label="Longitude" error={errors.longitude?.message}>
                <Input type="number" step="any" {...register('longitude')} />
              </FormField>
            </div>
          </Card>

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={!isDirty}
              onClick={() => reset(toFormValues(organisationQuery.data!))}
            >
              Discard changes
            </Button>
            <Button type="submit" loading={updateMutation.isPending} disabled={!isDirty}>
              Save changes
            </Button>
          </div>
        </form>
      )}
    </OrgLayout>
  );
}
