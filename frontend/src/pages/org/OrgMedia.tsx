import { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isApiError } from '../../api/errors';
import { mediaApi } from '../../api/media';
import { opportunitiesApi } from '../../api/opportunities';
import { organisationsApi } from '../../api/organisations';
import { Alert } from '../../components/ui/Alert';
import { Avatar } from '../../components/ui/Avatar';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { OrgLayout } from './OrgLayout';

const MODERATION_TONES: Record<string, BadgeTone> = {
  PENDING_APPROVAL: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
};

function friendlyError(error: unknown): string {
  return isApiError(error) ? (error.detail ?? error.message) : 'Something went wrong. Please try again.';
}

function LogoSection({ orgId }: { orgId: string }) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);

  const organisationQuery = useQuery({
    queryKey: ['organisation', orgId],
    queryFn: () => organisationsApi.get(orgId),
    enabled: Boolean(orgId),
  });

  const uploadLogoMutation = useMutation({
    mutationFn: async (file: File) => {
      const media = await mediaApi.upload(file);
      return organisationsApi.setLogo(orgId, media.id);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['organisation', orgId], updated);
      showToast({
        title: 'Logo updated',
        description: "It will appear publicly once it's approved.",
        variant: 'success',
      });
    },
    onError: (error) =>
      showToast({ title: 'Could not update logo', description: friendlyError(error), variant: 'error' }),
    onSettled: () => {
      if (inputRef.current) inputRef.current.value = '';
    },
  });

  return (
    <Card className="space-y-4">
      <h2 className="text-base font-semibold text-ink">Organisation logo</h2>
      <div className="flex items-center gap-4">
        {organisationQuery.data && (
          <Avatar
            name={organisationQuery.data.name}
            src={
              organisationQuery.data.logoMediaId
                ? mediaApi.fileUrl(organisationQuery.data.logoMediaId)
                : undefined
            }
            size="lg"
          />
        )}
        <div>
          <label htmlFor="logo-upload" className="sr-only">
            Upload a logo
          </label>
          <input
            ref={inputRef}
            id="logo-upload"
            type="file"
            accept="image/*"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) uploadLogoMutation.mutate(file);
            }}
            className="block text-sm text-ink-muted file:mr-3 file:rounded-lg file:border-0 file:bg-accent file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-accent-hover"
          />
          {uploadLogoMutation.isPending && <p className="mt-1 text-sm text-ink-subtle">Uploading&hellip;</p>}
        </div>
      </div>
    </Card>
  );
}

function OpportunityImagesSection({ orgId }: { orgId: string }) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [opportunityId, setOpportunityId] = useState('');

  const opportunitiesQuery = useQuery({
    queryKey: ['organisation', orgId, 'opportunities', 'media-picker'],
    queryFn: () => opportunitiesApi.listForOrganisation(orgId, undefined, 0, 100),
    enabled: Boolean(orgId),
  });

  const imagesQuery = useQuery({
    queryKey: ['opportunity', opportunityId, 'images'],
    queryFn: () => opportunitiesApi.images(opportunityId),
    enabled: Boolean(opportunityId),
  });

  function invalidateImages() {
    queryClient.invalidateQueries({ queryKey: ['opportunity', opportunityId, 'images'] });
  }

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const media = await mediaApi.upload(file);
      return opportunitiesApi.attachImage(opportunityId, {
        mediaId: media.id,
        primaryImage: (imagesQuery.data ?? []).length === 0,
      });
    },
    onSuccess: () => {
      invalidateImages();
      showToast({
        title: 'Image uploaded',
        description: "It will appear publicly once it's approved.",
        variant: 'success',
      });
    },
    onError: (error) =>
      showToast({ title: 'Could not upload image', description: friendlyError(error), variant: 'error' }),
    onSettled: () => {
      if (inputRef.current) inputRef.current.value = '';
    },
  });

  const makePrimaryMutation = useMutation({
    mutationFn: (imageId: string) => opportunitiesApi.makePrimaryImage(opportunityId, imageId),
    onSuccess: () => {
      invalidateImages();
      showToast({ title: 'Primary image updated', variant: 'success' });
    },
    onError: (error) =>
      showToast({
        title: 'Could not update primary image',
        description: friendlyError(error),
        variant: 'error',
      }),
  });

  const removeMutation = useMutation({
    mutationFn: (imageId: string) => opportunitiesApi.detachImage(opportunityId, imageId),
    onSuccess: () => {
      invalidateImages();
      showToast({ title: 'Image removed', variant: 'success' });
    },
    onError: (error) =>
      showToast({ title: 'Could not remove image', description: friendlyError(error), variant: 'error' }),
  });

  const opportunities = opportunitiesQuery.data?.items ?? [];

  return (
    <Card className="space-y-4">
      <h2 className="text-base font-semibold text-ink">Opportunity images</h2>
      <FormField label="Opportunity" htmlFor="media-opportunity-picker">
        <Select
          id="media-opportunity-picker"
          value={opportunityId}
          onChange={(event) => setOpportunityId(event.target.value)}
        >
          <option value="">Choose an opportunity</option>
          {opportunities.map((opportunity) => (
            <option key={opportunity.id} value={opportunity.id}>
              {opportunity.title}
            </option>
          ))}
        </Select>
      </FormField>

      {opportunityId && (
        <>
          <div>
            <label htmlFor="opportunity-image-upload" className="sr-only">
              Upload an image
            </label>
            <input
              ref={inputRef}
              id="opportunity-image-upload"
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) uploadMutation.mutate(file);
              }}
              className="block text-sm text-ink-muted file:mr-3 file:rounded-lg file:border-0 file:bg-accent file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-accent-hover"
            />
            {uploadMutation.isPending && <p className="mt-1 text-sm text-ink-subtle">Uploading&hellip;</p>}
          </div>

          {imagesQuery.isLoading && <Skeleton className="h-32" />}
          {imagesQuery.isError && (
            <ErrorState
              description="We couldn't load images for this opportunity."
              onRetry={() => imagesQuery.refetch()}
            />
          )}
          {imagesQuery.data && imagesQuery.data.length === 0 && (
            <EmptyState
              title="No images yet"
              description="Upload a photo to help this opportunity stand out."
            />
          )}

          {imagesQuery.data && imagesQuery.data.length > 0 && (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {imagesQuery.data.map((image) => (
                <li key={image.id} className="overflow-hidden rounded-lg border border-border">
                  <img
                    src={mediaApi.thumbnailUrl(image.mediaId)}
                    alt={image.caption ?? ''}
                    className="h-36 w-full object-cover"
                  />
                  <div className="space-y-2 p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={MODERATION_TONES[image.moderationStatus] ?? 'neutral'}>
                        {image.moderationStatus}
                      </Badge>
                      {image.primaryImage && <Badge tone="accent">Primary</Badge>}
                    </div>
                    <div className="flex gap-2">
                      {!image.primaryImage && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => makePrimaryMutation.mutate(image.id)}
                        >
                          Make primary
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => removeMutation.mutate(image.id)}>
                        Remove
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Card>
  );
}

export default function OrgMedia() {
  const { orgId = '' } = useParams<{ orgId: string }>();

  return (
    <OrgLayout
      title="Media library"
      description="Photos help volunteers picture what taking part looks like."
    >
      <Alert variant="info" className="mb-6">
        Every image is checked by our moderation team before it appears publicly. Uploads show as "pending
        approval" until then.
      </Alert>
      <div className="space-y-6">
        <LogoSection orgId={orgId} />
        <OpportunityImagesSection orgId={orgId} />
      </div>
    </OrgLayout>
  );
}
