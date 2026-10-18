import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Container } from '../../components/layout/Container';

/**
 * Shown for an unknown route, and for anything the caller is not entitled to know exists.
 * A draft organisation or an unapproved opportunity deliberately lands here rather than on
 * a "forbidden" page, which would confirm it is real.
 */
export default function NotFound() {
  const navigate = useNavigate();

  return (
    <Container className="flex justify-center py-20">
      <div className="w-full max-w-md text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">404</p>
        <h1 className="mt-2 text-2xl font-semibold text-ink">We can&rsquo;t find that page</h1>
        <p className="mt-3 text-ink-subtle">
          The link may be out of date, or the opportunity may no longer be listed.
        </p>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button onClick={() => navigate('/opportunities')}>Find volunteering</Button>
          <Button variant="secondary" onClick={() => navigate('/')}>
            Back to home
          </Button>
        </div>
      </div>
    </Container>
  );
}
