import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { availabilityPostsApi } from '../../api/availabilityPosts';
import { PageHeader } from '../../components/layout/PageHeader';
import { useToast } from '../../components/ui/Toast';
import { AvailabilityPostForm } from './AvailabilityPostForm';

export default function NewAvailabilityPost() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return (
    <div className="space-y-6">
      <PageHeader
        title="New availability post"
        description="Saved as a draft first — you choose when to submit it for approval."
      />
      <AvailabilityPostForm
        submitLabel="Save draft"
        onSubmit={async (request) => {
          await availabilityPostsApi.create(request);
          await queryClient.invalidateQueries({ queryKey: ['availability-posts', 'mine'] });
          showToast({ title: 'Availability post saved as a draft', variant: 'success' });
          navigate('/my/availability-posts');
        }}
      />
    </div>
  );
}
