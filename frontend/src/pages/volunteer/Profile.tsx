import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { applyServerErrorsToForm, isApiError } from '../../api/errors';
import { profileApi, type VolunteerProfileUpdateRequest } from '../../api/profile';
import { referenceApi } from '../../api/reference';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { PageHeader } from '../../components/layout/PageHeader';
import { MultiSelect } from '../../components/ui/MultiSelect';
import { NumberStepper } from '../../components/ui/NumberStepper';
import { Skeleton } from '../../components/ui/Skeleton';
import { Switch } from '../../components/ui/Switch';
import { Textarea } from '../../components/ui/Textarea';
import { useToast } from '../../components/ui/Toast';

const schema = z.object({
  displayName: z.string().min(1, 'Enter your name').max(120),
  telephone: z.string().max(40).optional().or(z.literal('')),
  homeTown: z.string().max(120).optional().or(z.literal('')),
  postcodeArea: z.string().max(12).optional().or(z.literal('')),
  travelRadiusKm: z.number().min(1).max(500),
  bio: z.string().max(2000).optional().or(z.literal('')),
  skills: z.string().max(1000).optional().or(z.literal('')),
  accessibilityNotes: z.string().max(1000).optional().or(z.literal('')),
  discoverable: z.boolean(),
  shareContactWithVerified: z.boolean(),
  participateInReputation: z.boolean(),
  activityTypeIds: z.array(z.string()),
  causeTypeIds: z.array(z.string()),
});

type FormValues = z.infer<typeof schema>;

export default function Profile() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: profileApi.get });
  const referenceQuery = useQuery({ queryKey: ['reference', 'all'], queryFn: referenceApi.all });

  const {
    register,
    handleSubmit,
    control,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      displayName: '',
      telephone: '',
      homeTown: '',
      postcodeArea: '',
      travelRadiusKm: 10,
      bio: '',
      skills: '',
      accessibilityNotes: '',
      discoverable: true,
      shareContactWithVerified: false,
      participateInReputation: true,
      activityTypeIds: [],
      causeTypeIds: [],
    },
  });

  useEffect(() => {
    if (!profileQuery.data) return;
    const profile = profileQuery.data;
    reset({
      displayName: profile.displayName,
      telephone: profile.telephone ?? '',
      homeTown: profile.homeTown ?? '',
      postcodeArea: profile.postcodeArea ?? '',
      travelRadiusKm: profile.travelRadiusKm,
      bio: profile.bio ?? '',
      skills: profile.skills ?? '',
      accessibilityNotes: profile.accessibilityNotes ?? '',
      discoverable: profile.discoverable,
      shareContactWithVerified: profile.shareContactWithVerified,
      participateInReputation: profile.participateInReputation,
      activityTypeIds: profile.activityTypes.map((a) => a.id),
      causeTypeIds: profile.causeTypes.map((c) => c.id),
    });
  }, [profileQuery.data, reset]);

  const saveMutation = useMutation({
    mutationFn: (values: FormValues) => {
      const request: VolunteerProfileUpdateRequest = {
        ...values,
        telephone: values.telephone || undefined,
        homeTown: values.homeTown || undefined,
        postcodeArea: values.postcodeArea || undefined,
        bio: values.bio || undefined,
        skills: values.skills || undefined,
        accessibilityNotes: values.accessibilityNotes || undefined,
      };
      return profileApi.update(request);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['profile'], updated);
      showToast({ title: 'Profile saved', variant: 'success' });
    },
    onError: (error) => applyServerErrorsToForm(error, setError),
  });

  if (profileQuery.isLoading || referenceQuery.isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Your profile" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  // A 404 means this account has no profile row yet, not that anything is broken. The
  // form's own defaults are a perfectly good empty profile, and saving creates it — so
  // show the form rather than an error the reader can do nothing about.
  const profileMissing = isApiError(profileQuery.error) && profileQuery.error.status === 404;

  if ((profileQuery.isError && !profileMissing) || referenceQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Your profile" />
        <ErrorState description="We couldn't load your profile." onRetry={() => profileQuery.refetch()} />
      </div>
    );
  }

  const activityOptions = (referenceQuery.data?.activityTypes ?? []).map((a) => ({
    value: a.id,
    label: a.label,
  }));
  const causeOptions = (referenceQuery.data?.causeTypes ?? []).map((c) => ({ value: c.id, label: c.label }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Your profile"
        description="This is what organisations see when you request a place, and — if you allow it — when they search for volunteers."
      />

      <form onSubmit={handleSubmit((values) => saveMutation.mutate(values))} noValidate className="space-y-6">
        {errors.root && <Alert variant="error">{errors.root.message}</Alert>}

        <Card className="space-y-4">
          <h2 className="text-base font-semibold text-ink">About you</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Display name" error={errors.displayName?.message} required>
              <Input {...register('displayName')} />
            </FormField>
            <FormField
              label="Telephone"
              error={errors.telephone?.message}
              description="Only shared with an organisation once you have a confirmed booking with them."
            >
              <Input type="tel" {...register('telephone')} />
            </FormField>
            <FormField label="Home town" error={errors.homeTown?.message}>
              <Input {...register('homeTown')} />
            </FormField>
            <FormField
              label="Postcode area"
              error={errors.postcodeArea?.message}
              description="Just the outward part, e.g. “M1” — never your full address."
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
                  label="Travel radius (km)"
                  value={field.value}
                  onChange={field.onChange}
                  min={1}
                  max={500}
                />
              </div>
            )}
          />
          <FormField
            label="Bio"
            error={errors.bio?.message}
            description="A short introduction organisations will see alongside your requests."
          >
            <Textarea rows={4} {...register('bio')} />
          </FormField>
          <FormField
            label="Skills"
            error={errors.skills?.message}
            description="Anything relevant, e.g. first aid, driving, food hygiene."
          >
            <Textarea rows={2} {...register('skills')} />
          </FormField>
          <FormField
            label="Accessibility notes"
            error={errors.accessibilityNotes?.message}
            description="Anything an organisation should know to make a session work for you."
          >
            <Textarea rows={2} {...register('accessibilityNotes')} />
          </FormField>
        </Card>

        <Card className="space-y-4">
          <h2 className="text-base font-semibold text-ink">Preferences</h2>
          <Controller
            control={control}
            name="activityTypeIds"
            render={({ field }) => (
              <MultiSelect
                legend="Preferred activity types"
                options={activityOptions}
                values={field.value}
                onChange={field.onChange}
                variant="chips"
              />
            )}
          />
          <Controller
            control={control}
            name="causeTypeIds"
            render={({ field }) => (
              <MultiSelect
                legend="Causes you care about"
                options={causeOptions}
                values={field.value}
                onChange={field.onChange}
                variant="chips"
              />
            )}
          />
        </Card>

        <Card className="space-y-4">
          <h2 className="text-base font-semibold text-ink">Privacy</h2>
          <Controller
            control={control}
            name="discoverable"
            render={({ field }) => (
              <div>
                <Switch
                  checked={field.value}
                  onChange={field.onChange}
                  label="Discoverable by verified organisations"
                />
                <p className="mt-1 text-sm text-ink-muted">
                  When on, verified organisations can find your availability posts and profile summary while
                  searching for volunteers, and may invite you to opportunities. Your home address is never
                  shown — only your postcode area and travel radius.
                </p>
              </div>
            )}
          />
          <Controller
            control={control}
            name="shareContactWithVerified"
            render={({ field }) => (
              <div>
                <Switch
                  checked={field.value}
                  onChange={field.onChange}
                  label="Share contact details with verified organisations"
                />
                <p className="mt-1 text-sm text-ink-muted">
                  Lets a verified organisation see your telephone number once you have a confirmed booking
                  with them, instead of only messaging through GiveDay.
                </p>
              </div>
            )}
          />
          <Controller
            control={control}
            name="participateInReputation"
            render={({ field }) => (
              <div>
                <Switch checked={field.value} onChange={field.onChange} label="Participate in reputation" />
                <p className="mt-1 text-sm text-ink-muted">
                  Lets organisations you've volunteered with leave you a review, and lets you build a
                  volunteering history other organisations can see.
                </p>
              </div>
            )}
          />
        </Card>

        <div className="flex justify-end">
          <Button type="submit" loading={saveMutation.isPending} disabled={!isDirty}>
            Save changes
          </Button>
        </div>
      </form>
    </div>
  );
}
