import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { applyServerErrorsToForm, isApiError } from '../../api/errors';
import { organisationsApi, type OrganisationMemberResponse } from '../../api/organisations';
import type { OrganisationRole } from '../../api/types';
import { Alert } from '../../components/ui/Alert';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { useIsOrgAdmin, OrgLayout } from './OrgLayout';

const STATUS_TONES: Record<string, BadgeTone> = {
  ACTIVE: 'success',
  INVITED: 'accent',
  SUSPENDED: 'warning',
  REMOVED: 'neutral',
};

const inviteSchema = z.object({
  email: z.string().min(1, "Enter the person's email address").email('Enter a valid email address'),
  orgRole: z.enum(['ADMIN', 'MEMBER']),
});

type InviteFormValues = z.infer<typeof inviteSchema>;

function friendlyError(error: unknown): string {
  if (isApiError(error)) {
    if (error.code === 'member.last_admin') {
      return 'This is the only active administrator. Make somebody else an administrator first.';
    }
    return error.detail ?? error.message;
  }
  return 'Something went wrong. Please try again.';
}

export default function OrgMembers() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const isAdmin = useIsOrgAdmin();
  const [page, setPage] = useState(1);

  const membersQuery = useQuery({
    queryKey: ['organisation', orgId, 'members', page],
    queryFn: () => organisationsApi.members(orgId, page - 1, 50),
    enabled: Boolean(orgId),
  });

  const members = membersQuery.data?.items ?? [];
  const activeAdminCount = members.filter(
    (member) => member.orgRole === 'ADMIN' && member.status === 'ACTIVE',
  ).length;

  function invalidateMembers() {
    queryClient.invalidateQueries({ queryKey: ['organisation', orgId, 'members'] });
  }

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<InviteFormValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { orgRole: 'MEMBER' },
  });

  const inviteMutation = useMutation({
    mutationFn: (values: InviteFormValues) => organisationsApi.inviteMember(orgId, values),
    onSuccess: () => {
      invalidateMembers();
      reset({ email: '', orgRole: 'MEMBER' });
      showToast({ title: 'Invitation sent', variant: 'success' });
    },
    onError: (error) => applyServerErrorsToForm(error, setError),
  });

  const updateMutation = useMutation({
    mutationFn: (vars: { memberId: string; orgRole?: OrganisationRole; status?: string }) =>
      organisationsApi.updateMember(orgId, vars.memberId, {
        orgRole: vars.orgRole,
        status: vars.status as OrganisationMemberResponse['status'] | undefined,
      }),
    onSuccess: () => {
      invalidateMembers();
      showToast({ title: 'Member updated', variant: 'success' });
    },
    onError: (error) =>
      showToast({ title: 'Could not update member', description: friendlyError(error), variant: 'error' }),
  });

  const removeMutation = useMutation({
    mutationFn: (memberId: string) => organisationsApi.removeMember(orgId, memberId),
    onSuccess: () => {
      invalidateMembers();
      showToast({ title: 'Member removed', variant: 'success' });
    },
    onError: (error) =>
      showToast({ title: 'Could not remove member', description: friendlyError(error), variant: 'error' }),
  });

  function isOnlyActiveAdmin(member: OrganisationMemberResponse): boolean {
    return member.orgRole === 'ADMIN' && member.status === 'ACTIVE' && activeAdminCount <= 1;
  }

  return (
    <OrgLayout title="Members" description="Who can manage this organisation on GiveDay.">
      {!isAdmin && (
        <Alert variant="info" className="mb-6">
          Only administrators can invite, change or remove members. Contact an administrator if you need a
          change made.
        </Alert>
      )}

      {isAdmin && (
        <Card className="mb-6">
          <h2 className="text-base font-semibold text-ink">Invite a member</h2>
          <p className="mt-1 text-sm text-ink-muted">
            They must already have a GiveDay account. Ask them to register first if they don't.
          </p>
          <form
            onSubmit={handleSubmit((values) => inviteMutation.mutate(values))}
            noValidate
            className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end"
          >
            {errors.root && (
              <Alert variant="error" className="sm:basis-full">
                {errors.root.message}
              </Alert>
            )}
            <div className="flex-1">
              <FormField label="Email address" error={errors.email?.message} required>
                <Input type="email" {...register('email')} />
              </FormField>
            </div>
            <div className="w-full sm:w-48">
              <FormField label="Role" error={errors.orgRole?.message}>
                <Select {...register('orgRole')}>
                  <option value="MEMBER">Member</option>
                  <option value="ADMIN">Administrator</option>
                </Select>
              </FormField>
            </div>
            <Button type="submit" loading={inviteMutation.isPending}>
              Send invite
            </Button>
          </form>
        </Card>
      )}

      {membersQuery.isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      )}

      {membersQuery.isError && (
        <ErrorState description="We couldn't load the member list." onRetry={() => membersQuery.refetch()} />
      )}

      {membersQuery.data && members.length === 0 && (
        <EmptyState
          title="No members yet"
          description="Invite colleagues to help manage this organisation."
        />
      )}

      {membersQuery.data && members.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface text-xs font-medium uppercase tracking-wide text-ink-subtle">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Name
                </th>
                <th scope="col" className="px-4 py-3">
                  Email
                </th>
                <th scope="col" className="px-4 py-3">
                  Role
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                {isAdmin && (
                  <th scope="col" className="px-4 py-3 text-right">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-white">
              {members.map((member) => {
                const protectedAdmin = isOnlyActiveAdmin(member);
                return (
                  <tr key={member.id}>
                    <td className="px-4 py-3 font-medium text-ink">{member.displayName}</td>
                    <td className="px-4 py-3 text-ink-muted">{member.email}</td>
                    <td className="px-4 py-3">
                      {isAdmin && member.status !== 'REMOVED' ? (
                        <Select
                          aria-label={`Role for ${member.displayName}`}
                          value={member.orgRole}
                          disabled={protectedAdmin || updateMutation.isPending}
                          onChange={(event) =>
                            updateMutation.mutate({
                              memberId: member.id,
                              orgRole: event.target.value as OrganisationRole,
                            })
                          }
                          className="w-36"
                        >
                          <option value="MEMBER">Member</option>
                          <option value="ADMIN">Administrator</option>
                        </Select>
                      ) : member.orgRole === 'ADMIN' ? (
                        'Administrator'
                      ) : (
                        'Member'
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={STATUS_TONES[member.status] ?? 'neutral'}>{member.status}</Badge>
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          {member.status === 'ACTIVE' && (
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={protectedAdmin || updateMutation.isPending}
                              onClick={() =>
                                updateMutation.mutate({ memberId: member.id, status: 'SUSPENDED' })
                              }
                            >
                              Suspend
                            </Button>
                          )}
                          {member.status === 'SUSPENDED' && (
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={updateMutation.isPending}
                              onClick={() => updateMutation.mutate({ memberId: member.id, status: 'ACTIVE' })}
                            >
                              Reactivate
                            </Button>
                          )}
                          {member.status !== 'REMOVED' && (
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={protectedAdmin || removeMutation.isPending}
                              onClick={() => {
                                if (window.confirm(`Remove ${member.displayName} from this organisation?`)) {
                                  removeMutation.mutate(member.id);
                                }
                              }}
                            >
                              Remove
                            </Button>
                          )}
                        </div>
                        {protectedAdmin && (
                          <p className="mt-1 text-right text-xs text-ink-subtle">Only active administrator</p>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {membersQuery.data && (
        <Pagination
          page={page}
          totalPages={membersQuery.data.totalPages}
          onPageChange={setPage}
          className="mt-6"
        />
      )}
    </OrgLayout>
  );
}
