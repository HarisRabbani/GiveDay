import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { authApi } from '../../api/auth';
import { applyServerErrorsToForm } from '../../api/errors';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Container } from '../../components/layout/Container';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';

// Mirrors the backend's PasswordPolicy.MIN_LENGTH (10) so a violation is caught before
// the round trip, but the server remains the source of truth.
const MIN_PASSWORD_LENGTH = 10;

const schema = z
  .object({
    displayName: z.string().min(1, 'Enter your name').max(120),
    email: z.string().min(1, 'Enter your email address').email('Enter a valid email address').max(320),
    telephone: z.string().max(40).optional().or(z.literal('')),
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

export default function Register() {
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  async function onSubmit(values: FormValues) {
    try {
      const response = await authApi.register({
        email: values.email,
        password: values.password,
        displayName: values.displayName,
        telephone: values.telephone || undefined,
      });
      setRegisteredEmail(response.email);
    } catch (error) {
      applyServerErrorsToForm(error, setError);
    }
  }

  if (registeredEmail) {
    return (
      <Container className="flex justify-center py-16">
        <div className="w-full max-w-sm text-center">
          <h1 className="text-2xl font-semibold text-ink">Check your email</h1>
          <p className="mt-3 text-sm text-ink-muted">
            We&apos;ve sent a verification link to{' '}
            <span className="font-medium text-ink">{registeredEmail}</span>. Follow it to activate your
            account, then sign in.
          </p>
          <Link to="/signin" className="mt-6 inline-block font-medium text-accent hover:underline">
            Go to sign in
          </Link>
          <p className="mt-4 text-xs text-ink-subtle">
            Setting up an organisation? Sign in, then{' '}
            <Link to="/signin?next=%2Forg%2Fnew" className="font-medium text-accent hover:underline">
              create it here
            </Link>
            .
          </p>
        </div>
      </Container>
    );
  }

  return (
    <Container className="flex justify-center py-16">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold text-ink">Create an account</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Already have one?{' '}
          <Link to="/signin" className="font-medium text-accent hover:underline">
            Sign in
          </Link>
          .
        </p>

        <form className="mt-8 space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
          {errors.root && <Alert variant="error">{errors.root.message}</Alert>}

          <FormField label="Full name" error={errors.displayName?.message} required>
            <Input type="text" autoComplete="name" {...register('displayName')} />
          </FormField>

          <FormField label="Email address" error={errors.email?.message} required>
            <Input type="email" autoComplete="email" {...register('email')} />
          </FormField>

          <FormField label="Telephone" error={errors.telephone?.message} description="Optional.">
            <Input type="tel" autoComplete="tel" {...register('telephone')} />
          </FormField>

          <FormField
            label="Password"
            error={errors.password?.message}
            description={`At least ${MIN_PASSWORD_LENGTH} characters.`}
            required
          >
            <Input type="password" autoComplete="new-password" {...register('password')} />
          </FormField>

          <FormField label="Confirm password" error={errors.confirmPassword?.message} required>
            <Input type="password" autoComplete="new-password" {...register('confirmPassword')} />
          </FormField>

          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
            Create account
          </Button>

          <p className="text-xs text-ink-subtle">
            Registering an organisation? Create your account first, then{' '}
            <Link to="/signin?next=%2Forg%2Fnew" className="font-medium text-accent hover:underline">
              set up your organisation
            </Link>
            .
          </p>
        </form>
      </div>
    </Container>
  );
}
