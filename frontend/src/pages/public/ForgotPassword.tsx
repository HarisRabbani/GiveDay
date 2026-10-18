import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { authApi } from '../../api/auth';
import { Button } from '../../components/ui/Button';
import { Container } from '../../components/layout/Container';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';

const schema = z.object({
  email: z.string().min(1, 'Enter your email address').email('Enter a valid email address'),
});

type FormValues = z.infer<typeof schema>;

export default function ForgotPassword() {
  const [submitted, setSubmitted] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  async function onSubmit(values: FormValues) {
    // The backend returns 202 whether or not the address exists, and so do we: this
    // form must never reveal whether an email address has an account.
    try {
      await authApi.forgotPassword(values.email);
    } finally {
      setSubmitted(true);
    }
  }

  if (submitted) {
    return (
      <Container className="flex justify-center py-16">
        <div className="w-full max-w-sm text-center">
          <h1 className="text-2xl font-semibold text-ink">Check your email</h1>
          <p className="mt-3 text-sm text-ink-muted">
            If an account exists for that email address, we&apos;ve sent a link to reset your password. It
            should arrive within a few minutes.
          </p>
          <Link to="/signin" className="mt-6 inline-block font-medium text-accent hover:underline">
            Back to sign in
          </Link>
        </div>
      </Container>
    );
  }

  return (
    <Container className="flex justify-center py-16">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold text-ink">Forgot your password?</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Enter the email address on your account and we&apos;ll send you a link to reset it.
        </p>

        <form className="mt-8 space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
          <FormField label="Email address" error={errors.email?.message} required>
            <Input type="email" autoComplete="email" {...register('email')} />
          </FormField>

          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
            Send reset link
          </Button>

          <p className="text-center text-sm text-ink-muted">
            <Link to="/signin" className="font-medium text-accent hover:underline">
              Back to sign in
            </Link>
          </p>
        </form>
      </div>
    </Container>
  );
}
