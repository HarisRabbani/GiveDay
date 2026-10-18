import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { applyServerErrorsToForm } from '../../api/errors';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Container } from '../../components/layout/Container';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { useAuth } from '../../lib/auth';

const schema = z.object({
  email: z.string().min(1, 'Enter your email address').email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});

type FormValues = z.infer<typeof schema>;

/** Where to send someone after signing in: back to the page they were on, or the dashboard. */
function useRedirectTarget(): string {
  const [searchParams] = useSearchParams();
  const next = searchParams.get('next');
  return next && next.startsWith('/') ? next : '/dashboard';
}

export default function SignIn() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const redirectTo = useRedirectTarget();
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  async function onSubmit(values: FormValues) {
    setSubmitting(true);
    try {
      await login(values.email, values.password);
      navigate(redirectTo, { replace: true });
    } catch (error) {
      applyServerErrorsToForm(error, setError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Container className="flex justify-center py-16">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold text-ink">Sign in</h1>
        <p className="mt-1 text-sm text-ink-muted">
          New to GiveDay?{' '}
          <Link to="/register" className="font-medium text-accent hover:underline">
            Create an account
          </Link>
          .
        </p>

        <form className="mt-8 space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
          {errors.root && <Alert variant="error">{errors.root.message}</Alert>}

          <FormField label="Email address" error={errors.email?.message} required>
            <Input type="email" autoComplete="email" {...register('email')} />
          </FormField>

          <FormField label="Password" error={errors.password?.message} required>
            <Input type="password" autoComplete="current-password" {...register('password')} />
          </FormField>

          <div className="flex items-center justify-between">
            <Link to="/forgot-password" className="text-sm font-medium text-accent hover:underline">
              Forgotten your password?
            </Link>
          </div>

          <Button type="submit" size="lg" className="w-full" loading={submitting}>
            Sign in
          </Button>
        </form>
      </div>
    </Container>
  );
}
