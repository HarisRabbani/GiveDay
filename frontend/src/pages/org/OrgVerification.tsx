import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isApiError } from '../../api/errors';
import { organisationsApi } from '../../api/organisations';
import type { OrganisationStatus } from '../../api/types';
import { Alert } from '../../components/ui/Alert';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { OrgLayout } from './OrgLayout';

const STATUS_LABELS: Record<OrganisationStatus, string> = {
  DRAFT: 'Draft',
  PENDING_VERIFICATION: 'Pending review',
  CHANGES_REQUESTED: 'Changes requested',
  VERIFIED: 'Verified',
  REJECTED: 'Not verified',
  SUSPENDED: 'Suspended',
};

const STATUS_TONES: Record<OrganisationStatus, BadgeTone> = {
  DRAFT: 'neutral',
  PENDING_VERIFICATION: 'accent',
  CHANGES_REQUESTED: 'warning',
  VERIFIED: 'success',
  REJECTED: 'danger',
  SUSPENDED: 'danger',
};

interface Requirement {
  label: string;
  met: boolean;
}

/** Mirrors the checks `OrganisationService.submitForVerification` runs server-side. */
function requirementsFor(organisation: {
  description: string | null;
  publicEmail: string | null;
  publicTelephone: string | null;
  website: string | null;
  city: string | null;
  postcode: string | null;
}): Requirement[] {
  return [
    { label: 'A description of your organisation', met: Boolean(organisation.description?.trim()) },
    {
      label: 'A public email address, telephone number or website',
      met: Boolean(
        organisation.publicEmail?.trim() ||
        organisation.publicTelephone?.trim() ||
        organisation.website?.trim(),
      ),
    },
    {
      label: 'A town/city or postcode',
      met: Boolean(organisation.city?.trim() || organisation.postcode?.trim()),
    },
  ];
}

function CheckIcon({ met }: { met: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={`h-5 w-5 shrink-0 ${met ? 'text-success' : 'text-ink-subtle'}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
    >
      {met ? (
        <path d="M4 10.5l3.5 3.5L16 6" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <circle cx="10" cy="10" r="7" />
      )}
    </svg>
  );
}

export default function OrgVerification() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const organisationQuery = useQuery({
    queryKey: ['organisation', orgId],
    queryFn: () => organisationsApi.get(orgId),
    enabled: Boolean(orgId),
  });

  const submitMutation = useMutation({
    mutationFn: () => organisationsApi.submitForVerification(orgId),
    onSuccess: (updated) => {
      queryClient.setQueryData(['organisation', orgId], updated);
      showToast({ title: 'Submitted for verification', variant: 'success' });
    },
    onError: (error) => {
      const message = isApiError(error)
        ? (error.detail ?? error.message)
        : 'Something went wrong. Please try again.';
      showToast({ title: 'Could not submit', description: message, variant: 'error' });
    },
  });

  const organisation = organisationQuery.data;
  const requirements = organisation ? requirementsFor(organisation) : [];
  const allRequirementsMet = requirements.every((requirement) => requirement.met);
  const canSubmit =
    organisation && (organisation.status === 'DRAFT' || organisation.status === 'CHANGES_REQUESTED');

  return (
    <OrgLayout
      title="Verification"
      description="Verified organisations can publish opportunities and discover volunteers."
    >
      {organisationQuery.isLoading && <Skeleton className="h-48" />}
      {organisationQuery.isError && (
        <ErrorState
          description="We couldn't load your verification status."
          onRetry={() => organisationQuery.refetch()}
        />
      )}

      {organisation && (
        <div className="space-y-6">
          <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm text-ink-muted">Current status</p>
              <div className="mt-1 flex items-center gap-2">
                <Badge tone={STATUS_TONES[organisation.status]}>{STATUS_LABELS[organisation.status]}</Badge>
              </div>
            </div>
            {organisation.status === 'VERIFIED' && organisation.verifiedAt && (
              <p className="text-sm text-ink-subtle">
                Verified on {new Date(organisation.verifiedAt).toLocaleDateString('en-GB')}
              </p>
            )}
          </Card>

          {organisation.status === 'VERIFIED' && (
            <Alert variant="success" title="Your organisation is verified">
              You can publish opportunities to public search and invite volunteers who have posted their
              availability.
            </Alert>
          )}

          {organisation.status === 'PENDING_VERIFICATION' && (
            <Alert variant="info" title="Awaiting review">
              Your submission is with our review team.
              {organisation.verificationSubmittedAt &&
                ` Submitted on ${new Date(organisation.verificationSubmittedAt).toLocaleDateString('en-GB')}.`}{' '}
              We will let you know as soon as a decision is made.
            </Alert>
          )}

          {organisation.status === 'CHANGES_REQUESTED' && (
            <Alert variant="warning" title="Changes requested">
              A reviewer has asked for changes before this organisation can be verified.
              {organisation.verificationNotes && (
                <p className="mt-2 rounded-md bg-white/60 p-3 text-sm">"{organisation.verificationNotes}"</p>
              )}
            </Alert>
          )}

          {organisation.status === 'REJECTED' && (
            <Alert variant="error" title="Not verified">
              This organisation was not verified.
              {organisation.verificationNotes && (
                <p className="mt-2 rounded-md bg-white/60 p-3 text-sm">"{organisation.verificationNotes}"</p>
              )}
              <p className="mt-2">
                Contact GiveDay support if you believe this was a mistake or your circumstances have changed.
              </p>
            </Alert>
          )}

          {organisation.status === 'SUSPENDED' && (
            <Alert variant="error" title="Suspended">
              This organisation has been suspended. Contact GiveDay support for details.
            </Alert>
          )}

          {canSubmit && (
            <Card className="space-y-4">
              <h2 className="text-base font-semibold text-ink">Before you submit</h2>
              <ul className="space-y-2">
                {requirements.map((requirement) => (
                  <li key={requirement.label} className="flex items-center gap-2 text-sm text-ink">
                    <CheckIcon met={requirement.met} />
                    {requirement.label}
                  </li>
                ))}
              </ul>
              {!allRequirementsMet && (
                <p className="text-sm text-ink-muted">
                  Add the missing details on your{' '}
                  <a href={`/org/${orgId}/profile`} className="font-medium text-accent hover:underline">
                    organisation profile
                  </a>{' '}
                  first.
                </p>
              )}
              <Button
                onClick={() => submitMutation.mutate()}
                loading={submitMutation.isPending}
                disabled={!allRequirementsMet}
              >
                Submit for verification
              </Button>
            </Card>
          )}
        </div>
      )}
    </OrgLayout>
  );
}
