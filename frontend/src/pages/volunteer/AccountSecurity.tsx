import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { authApi } from '../../api/auth';
import { applyServerErrorsToForm, isApiError } from '../../api/errors';
import { profileApi } from '../../api/profile';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { PageHeader } from '../../components/layout/PageHeader';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z.string().min(8, 'Your new password must be at least 8 characters'),
    confirmPassword: z.string().min(1, 'Confirm your new password'),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    message: 'The passwords do not match',
    path: ['confirmPassword'],
  });

type PasswordFormValues = z.infer<typeof passwordSchema>;

function ChangePasswordForm() {
  const { showToast } = useToast();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<PasswordFormValues>({ resolver: zodResolver(passwordSchema) });

  const mutation = useMutation({
    mutationFn: (values: PasswordFormValues) => authApi.changePassword(values),
    onSuccess: () => {
      reset();
      showToast({ title: 'Password changed', variant: 'success' });
    },
    onError: (error) => applyServerErrorsToForm(error, setError),
  });

  return (
    <Card className="space-y-4">
      <h2 className="text-base font-semibold text-ink">Change password</h2>
      <form className="space-y-4" noValidate onSubmit={handleSubmit((values) => mutation.mutate(values))}>
        {errors.root && <Alert variant="error">{errors.root.message}</Alert>}
        <FormField label="Current password" error={errors.currentPassword?.message} required>
          <Input type="password" autoComplete="current-password" {...register('currentPassword')} />
        </FormField>
        <FormField label="New password" error={errors.newPassword?.message} required>
          <Input type="password" autoComplete="new-password" {...register('newPassword')} />
        </FormField>
        <FormField label="Confirm new password" error={errors.confirmPassword?.message} required>
          <Input type="password" autoComplete="new-password" {...register('confirmPassword')} />
        </FormField>
        <div className="flex justify-end">
          <Button type="submit" loading={mutation.isPending}>
            Change password
          </Button>
        </div>
      </form>
    </Card>
  );
}

function DeleteAccountCard() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);

  const mutation = useMutation({
    mutationFn: () => profileApi.deleteAccount(),
    onSuccess: async () => {
      await logout();
      navigate('/');
    },
    onError: (error) =>
      showToast({
        title: 'Could not delete your account',
        description: isApiError(error) ? (error.detail ?? error.message) : undefined,
        variant: 'error',
      }),
  });

  return (
    <Card className="space-y-3 border-danger-light">
      <h2 className="text-base font-semibold text-ink">Delete account</h2>
      <p className="text-sm text-ink-muted">
        Permanently deletes your profile, availability posts and saved data. Bookings you've made are kept,
        but anonymised, so organisations' records stay accurate — your name and contact details are removed
        from them. This can't be undone.
      </p>
      <div>
        <Button variant="danger" onClick={() => setOpen(true)}>
          Delete my account
        </Button>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Delete your account?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Keep my account
            </Button>
            <Button variant="danger" loading={mutation.isPending} onClick={() => mutation.mutate()}>
              Yes, delete my account
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-muted">
          Your profile and availability posts will be permanently removed. Past bookings stay on record for
          the organisations you volunteered with, but in an anonymised form — they'll no longer be linked to
          your name or contact details. This action cannot be undone.
        </p>
      </Modal>
    </Card>
  );
}

export default function AccountSecurity() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Account & security"
        description="Manage your password, download your data, or close your account."
      />

      <ChangePasswordForm />

      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-ink">Download your data</h2>
        <p className="text-sm text-ink-muted">
          Get a copy of your profile, bookings and availability posts as a file.
        </p>
        <div>
          <a href={profileApi.exportUrl()} className="inline-flex">
            <Button variant="secondary">Download my data</Button>
          </a>
        </div>
      </Card>

      <DeleteAccountCard />
    </div>
  );
}
