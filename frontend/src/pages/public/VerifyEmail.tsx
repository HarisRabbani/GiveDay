import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { authApi } from '../../api/auth';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Container } from '../../components/layout/Container';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Spinner } from '../../components/ui/Spinner';
import { useAuth } from '../../lib/auth';

type Status = 'verifying' | 'success' | 'failed' | 'missing-token';

export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const { user } = useAuth();
  const [status, setStatus] = useState<Status>(token ? 'verifying' : 'missing-token');
  const [resendEmail, setResendEmail] = useState(user?.email ?? '');
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    authApi
      .verifyEmail(token)
      .then(() => {
        if (!cancelled) setStatus('success');
      })
      .catch(() => {
        if (!cancelled) setStatus('failed');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleResend(event: FormEvent) {
    event.preventDefault();
    setResendState('sending');
    try {
      await authApi.resendVerification(resendEmail);
      setResendState('sent');
    } catch {
      setResendState('error');
    }
  }

  return (
    <Container className="flex justify-center py-16">
      <div className="w-full max-w-sm text-center">
        {status === 'verifying' && (
          <>
            <Spinner size="lg" label="Verifying your email" className="mx-auto text-accent" />
            <h1 className="mt-4 text-2xl font-semibold text-ink">Verifying your email&hellip;</h1>
          </>
        )}

        {status === 'missing-token' && (
          <>
            <h1 className="text-2xl font-semibold text-ink">Verify your email</h1>
            <Alert variant="error" className="mt-4 text-left">
              This link is missing its verification code.
            </Alert>
          </>
        )}

        {status === 'success' && (
          <>
            <h1 className="text-2xl font-semibold text-ink">Email verified</h1>
            <p className="mt-3 text-sm text-ink-muted">Your email address has been confirmed.</p>
            <Link to="/signin" className="mt-6 inline-block font-medium text-accent hover:underline">
              Go to sign in
            </Link>
          </>
        )}

        {status === 'failed' && (
          <>
            <h1 className="text-2xl font-semibold text-ink">We couldn&apos;t verify that link</h1>
            <p className="mt-3 text-sm text-ink-muted">
              This link may have expired or already been used. Request a new verification email below.
            </p>

            {resendState === 'sent' ? (
              <Alert variant="success" className="mt-4 text-left">
                If that address needs verifying, a new email is on its way.
              </Alert>
            ) : (
              <form onSubmit={handleResend} className="mt-6 space-y-4 text-left">
                {resendState === 'error' && (
                  <Alert variant="error">Something went wrong. Please try again.</Alert>
                )}
                <FormField label="Email address" htmlFor="resend-email" required>
                  <Input
                    id="resend-email"
                    type="email"
                    autoComplete="email"
                    value={resendEmail}
                    onChange={(event) => setResendEmail(event.target.value)}
                    required
                  />
                </FormField>
                <Button type="submit" className="w-full" loading={resendState === 'sending'}>
                  Resend verification email
                </Button>
              </form>
            )}
          </>
        )}
      </div>
    </Container>
  );
}
