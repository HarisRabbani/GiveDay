import { type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Container } from '../../components/layout/Container';
import { PageHeader } from '../../components/layout/PageHeader';
import { SidebarNav, type SidebarNavItem } from '../../components/layout/SidebarNav';

/** The caller's membership of one organisation, as exposed on `CurrentUser`. */
export interface OrgMembership {
  id: string;
  name: string;
  role: string;
  status: string;
  verified: boolean;
}

/** Looks up the caller's membership of the organisation named in the current route. */
export function useOrgMembership(): OrgMembership | undefined {
  const { orgId } = useParams<{ orgId: string }>();
  const { user } = useAuth();
  return user?.organisations.find((organisation) => organisation.id === orgId);
}

/** Whether the caller is an administrator of the organisation named in the current route. */
export function useIsOrgAdmin(): boolean {
  const membership = useOrgMembership();
  return membership?.role === 'ADMIN';
}

function navItems(orgId: string): SidebarNavItem[] {
  return [
    { to: `/org/${orgId}/dashboard`, label: 'Dashboard' },
    { to: `/org/${orgId}/opportunities`, label: 'Opportunities' },
    { to: `/org/${orgId}/bookings`, label: 'Booking requests' },
    { to: `/org/${orgId}/teams`, label: 'Upcoming teams' },
    { to: `/org/${orgId}/volunteers`, label: 'Find volunteers' },
    { to: `/org/${orgId}/invitations`, label: 'Invitations sent' },
    { to: `/org/${orgId}/freshness`, label: 'Needs reconfirming' },
    { to: `/org/${orgId}/reviews`, label: 'Reviews' },
    { to: `/org/${orgId}/media`, label: 'Media library' },
    { to: `/org/${orgId}/members`, label: 'Members' },
    { to: `/org/${orgId}/verification`, label: 'Verification' },
    { to: `/org/${orgId}/profile`, label: 'Organisation profile' },
  ];
}

export interface OrgLayoutProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}

/**
 * Shell shared by every page in the organisation area: section navigation on the left,
 * a page heading and the page's own content on the right. Each page supplies its own
 * `orgId`-scoped data fetching; this only handles the chrome the whole section shares.
 */
export function OrgLayout({ title, description, actions, children }: OrgLayoutProps) {
  const { orgId } = useParams<{ orgId: string }>();
  const membership = useOrgMembership();

  if (!orgId) return null;

  return (
    <Container className="py-8">
      <div className="grid gap-8 lg:grid-cols-[16rem_1fr]">
        <aside className="lg:sticky lg:top-8 lg:h-fit">
          <div className="mb-4">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-subtle">Organisation</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <p className="truncate font-semibold text-ink">{membership?.name ?? 'Your organisation'}</p>
              {membership &&
                (membership.verified ? (
                  <Badge tone="success">Verified</Badge>
                ) : (
                  <Badge tone="warning">Not verified</Badge>
                ))}
            </div>
          </div>
          <SidebarNav items={navItems(orgId)} />
        </aside>

        <div className="min-w-0">
          <PageHeader title={title} description={description} actions={actions} />
          {membership && membership.status !== 'ACTIVE' && (
            <Alert variant="warning" className="mt-6">
              Your membership of this organisation is {membership.status.toLowerCase()}. Some actions here may
              not be available to you.
            </Alert>
          )}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </Container>
  );
}
