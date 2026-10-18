import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { Spinner } from '../ui/Spinner';
import Forbidden from '../../pages/misc/Forbidden';

function FullPageSpinner() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Spinner size="lg" label="Loading your account" />
    </div>
  );
}

/** Redirects anonymous visitors to sign in, preserving where they were headed. */
export function RequireAuth() {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <FullPageSpinner />;

  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/signin?next=${next}`} replace />;
  }

  if (user.status === 'SUSPENDED' && location.pathname !== '/suspended') {
    return <Navigate to="/suspended" replace />;
  }

  return <Outlet />;
}

/** Renders a 403 page in place, rather than redirecting, when the signed-in user lacks the role. */
export function RequireRole({ role }: { role: string }) {
  const { hasRole, isLoading } = useAuth();

  if (isLoading) return <FullPageSpinner />;
  if (!hasRole(role)) return <Forbidden />;

  return <Outlet />;
}

/** Requires membership of at least one organisation (any role within it). */
export function RequireOrganisation() {
  const { isOrganisationMember, isLoading } = useAuth();

  if (isLoading) return <FullPageSpinner />;
  if (!isOrganisationMember) return <Forbidden />;

  return <Outlet />;
}
