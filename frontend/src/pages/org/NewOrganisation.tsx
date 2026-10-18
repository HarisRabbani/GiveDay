import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { applyServerErrorsToForm } from '../../api/errors';
import { organisationsApi } from '../../api/organisations';
import { useAuth } from '../../lib/auth';
import { Container } from '../../components/layout/Container';
import { PageHeader } from '../../components/layout/PageHeader';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Textarea } from '../../components/ui/Textarea';
import { useToast } from '../../components/ui/Toast';

const schema = z.object({
  name: z.string().min(1, 'Enter your organisation’s name').max(200),
  description: z.string().max(4000).optional().or(z.literal('')),
});

type FormValues = z.infer<typeof schema>;

/**
 * Creating an organisation, which is what turns a volunteer account into one that can
 * publish opportunities.
 *
 * <p>The organisation starts as a DRAFT and the creator becomes its administrator. The
 * rest of the detail — address, charity number, contact details — is filled in on the
 * organisation profile afterwards, because verification needs all of it and asking for it
 * up front would make this form long enough to abandon.
 */
export default function NewOrganisation() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { refresh } = useAuth();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', description: '' },
  });

  const createMutation = useMutation({
    mutationFn: (values: FormValues) =>
      organisationsApi.create({ name: values.name, description: values.description || undefined }),
    onSuccess: async (organisation) => {
      // The session's roles and organisation list both change, and every organisation
      // route is guarded by them — so the guard must see the new membership before we
      // navigate, or it renders Forbidden on a page the caller just created.
      await refresh();
      showToast({ title: `${organisation.name} created`, variant: 'success' });
      navigate(`/org/${organisation.id}/profile`);
    },
    onError: (error) => applyServerErrorsToForm(error, setError),
  });

  return (
    <Container className="py-8">
      <div className="mx-auto max-w-2xl space-y-6">
        <PageHeader
          title="Set up your organisation"
          description="This creates your organisation as a draft. You can complete its details and submit it for verification next — only verified organisations can publish opportunities."
        />

        <form
          onSubmit={handleSubmit((values) => createMutation.mutate(values))}
          noValidate
          className="space-y-6"
        >
          {errors.root && <Alert variant="error">{errors.root.message}</Alert>}

          <Card className="space-y-4">
            <FormField
              label="Organisation name"
              error={errors.name?.message}
              required
              description="The name volunteers will see on your listings."
            >
              <Input {...register('name')} autoFocus />
            </FormField>

            <FormField
              label="What your organisation does"
              error={errors.description?.message}
              description="Optional now — you can write this later on your organisation profile."
            >
              <Textarea rows={5} {...register('description')} />
            </FormField>
          </Card>

          <div className="flex flex-wrap gap-3">
            <Button type="submit" size="lg" loading={isSubmitting || createMutation.isPending}>
              Create organisation
            </Button>
            <Button type="button" variant="ghost" size="lg" onClick={() => navigate('/dashboard')}>
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </Container>
  );
}
