import { useNavigate } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Container } from '../../components/layout/Container';
import { useAuth } from '../../lib/auth';

/**
 * Shown to somebody whose account has been suspended.
 *
 * <p>A suspended account cannot sign in at all — the check lives in the authentication
 * provider — so this page exists for the case where a session was already open when the
 * suspension took effect, and to explain what happens next rather than just failing.
 */
export default function SuspendedNotice() {
  const navigate = useNavigate();
  const { logout } = useAuth();

  async function signOut() {
    await logout();
    navigate('/');
  }

  return (
    <Container className="flex justify-center py-20">
      <div className="w-full max-w-lg">
        <h1 className="text-2xl font-semibold text-ink">Your account is suspended</h1>

        <Alert variant="warning" className="mt-4">
          While an account is suspended you can&rsquo;t sign in, request bookings, send messages or publish
          availability.
        </Alert>

        <div className="mt-6 space-y-3 text-ink-subtle">
          <p>
            Accounts are usually suspended after a report about content or behaviour on the platform. Any
            bookings you had already made remain on record, and the organisations involved have been notified
            where relevant.
          </p>
          <p>
            If you think this is a mistake, reply to the email we sent you about the suspension and a
            moderator will look at it again.
          </p>
        </div>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button variant="secondary" onClick={signOut}>
            Sign out
          </Button>
          <Button variant="ghost" onClick={() => navigate('/')}>
            Back to home
          </Button>
        </div>
      </div>
    </Container>
  );
}
