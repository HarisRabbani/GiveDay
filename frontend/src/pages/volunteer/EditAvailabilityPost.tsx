import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { availabilityPostsApi } from '../../api/availabilityPosts';
import { PageHeader } from '../../components/layout/PageHeader';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { AvailabilityPostForm } from './AvailabilityPostForm';

export default function EditAvailabilityPost() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const query = useQuery({
    queryKey: ['availability-posts', id],
    queryFn: () => availabilityPostsApi.get(id!),
    enabled: Boolean(id),
  });

  if (query.isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Edit availability post" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Edit availability post" />
        <ErrorState description="We couldn't load this availability post." onRetry={() => query.refetch()} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Edit availability post"
        description={
          query.data.status === 'APPROVED'
            ? 'This post is already approved. Material changes will send it back for approval.'
            : undefined
        }
      />
      <AvailabilityPostForm
        initial={query.data}
        submitLabel="Save changes"
        onSubmit={async (request) => {
          await availabilityPostsApi.update(id!, request);
          await queryClient.invalidateQueries({ queryKey: ['availability-posts'] });
          showToast({ title: 'Availability post updated', variant: 'success' });
          navigate('/my/availability-posts');
        }}
      />
    </div>
  );
}
