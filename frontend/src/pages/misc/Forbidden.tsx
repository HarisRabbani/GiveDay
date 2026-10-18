import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Container } from '../../components/layout/Container';
import { useAuth } from '../../lib/auth';

/**
 * Shown when the caller is signed in but the action is not theirs to take — for example an
 * organisation member opening another organisation's area, or a volunteer reaching the
 * administration area.
 *
 * <p>The backend is what actually refuses these; this page only explains the refusal.
 */
export default function Forbidden() {
  const navigate = useNavigate();
  const { user } = useAuth();

  return (
    <Container className="flex justify-center py-20">
      <div className="w-full max-w-md text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">403</p>
        <h1 className="mt-2 text-2xl font-semibold text-ink">You don&rsquo;t have access to this</h1>
        <p className="mt-3 text-ink-subtle">
          {user
            ? 'Your account doesn’t have permission for this area. If you think it should, ask an administrator of your organisation to check your role.'
            : 'You may need to sign in with a different account.'}
        </p>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button onClick={() => navigate(user ? '/dashboard' : '/signin')}>
            {user ? 'Go to your dashboard' : 'Sign in'}
          </Button>
          <Button variant="secondary" onClick={() => navigate('/opportunities')}>
            Find volunteering
          </Button>
        </div>
      </div>
    </Container>
  );
}
