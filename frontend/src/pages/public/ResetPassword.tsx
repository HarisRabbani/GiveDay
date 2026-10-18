import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { authApi } from '../../api/auth';
import { isApiError } from '../../api/errors';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Container } from '../../components/layout/Container';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';

const MIN_PASSWORD_LENGTH = 10;

const schema = z
  .object({
    password: z
      .string()
      .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
      .max(200),
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

type FormValues = z.infer<typeof schema>;

const TOKEN_PROBLEM_CODES = new Set(['token.expired', 'token.used', 'token.invalid']);

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [tokenProblem, setTokenProblem] = useState(false);
  const [done, setDone] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  async function onSubmit(values: FormValues) {
    try {
      await authApi.resetPassword(token, values.password);
      setDone(true);
    } catch (error) {
      if (isApiError(error) && error.code && TOKEN_PROBLEM_CODES.has(error.code)) {
        setTokenProblem(true);
        return;
      }
      if (isApiError(error) && error.errors.length > 0) {
        for (const fieldError of error.errors) {
          setError(fieldError.field as keyof FormValues, { type: 'server', message: fieldError.message });
        }
      } else {
        setError('root', {
          type: 'server',
          message: isApiError(error) ? (error.detail ?? error.message) : 'Something went wrong.',
        });
      }
    }
  }

  if (!token) {
    return (
      <Container className="flex justify-center py-16">
        <div className="w-full max-w-sm text-center">
          <h1 className="text-2xl font-semibold text-ink">Reset your password</h1>
          <Alert variant="error" className="mt-4">
            This link is missing its reset code. Request a new one below.
          </Alert>
          <Link to="/forgot-password" className="mt-6 inline-block font-medium text-accent hover:underline">
            Request a new link
          </Link>
        </div>
      </Container>
    );
  }

  if (tokenProblem) {
    return (
      <Container className="flex justify-center py-16">
        <div className="w-full max-w-sm text-center">
          <h1 className="text-2xl font-semibold text-ink">This link has expired</h1>
          <p className="mt-3 text-sm text-ink-muted">
            Password reset links can only be used once and expire after a while. Request a new one to carry
            on.
          </p>
          <Link
            to="/forgot-password"
            className="mt-6 inline-block rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
          >
            Request a new link
          </Link>
        </div>
      </Container>
    );
  }

  if (done) {
    return (
      <Container className="flex justify-center py-16">
        <div className="w-full max-w-sm text-center">
          <h1 className="text-2xl font-semibold text-ink">Password updated</h1>
          <p className="mt-3 text-sm text-ink-muted">
            Your password has been changed. Sign in with your new password.
          </p>
          <Link to="/signin" className="mt-6 inline-block font-medium text-accent hover:underline">
            Go to sign in
          </Link>
        </div>
      </Container>
    );
  }

  return (
    <Container className="flex justify-center py-16">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold text-ink">Choose a new password</h1>

        <form className="mt-8 space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
          {errors.root && <Alert variant="error">{errors.root.message}</Alert>}

          <FormField
            label="New password"
            error={errors.password?.message}
            description={`At least ${MIN_PASSWORD_LENGTH} characters.`}
            required
          >
            <Input type="password" autoComplete="new-password" {...register('password')} />
          </FormField>

          <FormField label="Confirm new password" error={errors.confirmPassword?.message} required>
            <Input type="password" autoComplete="new-password" {...register('confirmPassword')} />
          </FormField>

          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
            Reset password
          </Button>
        </form>
      </div>
    </Container>
  );
}
