import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { VolunteerLayout } from './components/layout/VolunteerLayout';
import { RequireAuth, RequireRole, RequireOrganisation } from './components/routing/Guards';
import { Spinner } from './components/ui/Spinner';

function withSuspense(element: ReactNode): ReactNode {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <Spinner size="lg" />
        </div>
      }
    >
      {element}
    </Suspense>
  );
}

/** Wraps a lazily-imported page module's default export in a Suspense boundary. */
function lazyPage(loader: () => Promise<{ default: ComponentType }>): ReactNode {
  const LazyComponent = lazy(loader);
  return withSuspense(<LazyComponent />);
}

const publicRoutes: RouteObject[] = [
  { index: true, element: lazyPage(() => import('./pages/public/Home')) },
  { path: 'opportunities', element: lazyPage(() => import('./pages/public/OpportunitiesSearch')) },
  { path: 'opportunities/:id', element: lazyPage(() => import('./pages/public/OpportunityDetail')) },
  { path: 'organisations/:slug', element: lazyPage(() => import('./pages/public/OrganisationProfile')) },
  { path: 'signin', element: lazyPage(() => import('./pages/public/SignIn')) },
  { path: 'register', element: lazyPage(() => import('./pages/public/Register')) },
  { path: 'forgot-password', element: lazyPage(() => import('./pages/public/ForgotPassword')) },
  { path: 'reset-password', element: lazyPage(() => import('./pages/public/ResetPassword')) },
  { path: 'verify-email', element: lazyPage(() => import('./pages/public/VerifyEmail')) },
];

const volunteerRoutes: RouteObject[] = [
  {
    element: <RequireAuth />,
    children: [
      { path: 'suspended', element: lazyPage(() => import('./pages/misc/SuspendedNotice')) },
      {
        element: <VolunteerLayout />,
        children: [
          { path: 'dashboard', element: lazyPage(() => import('./pages/volunteer/Dashboard')) },
          { path: 'profile', element: lazyPage(() => import('./pages/volunteer/Profile')) },
          {
            path: 'my/availability-posts',
            element: lazyPage(() => import('./pages/volunteer/AvailabilityPosts')),
          },
          {
            path: 'my/availability-posts/new',
            element: lazyPage(() => import('./pages/volunteer/NewAvailabilityPost')),
          },
          {
            path: 'my/availability-posts/:id/edit',
            element: lazyPage(() => import('./pages/volunteer/EditAvailabilityPost')),
          },
          { path: 'my/bookings', element: lazyPage(() => import('./pages/volunteer/Bookings')) },
          {
            path: 'my/bookings/upcoming',
            element: lazyPage(() => import('./pages/volunteer/UpcomingBookings')),
          },
          { path: 'my/history', element: lazyPage(() => import('./pages/volunteer/History')) },
          { path: 'my/invitations', element: lazyPage(() => import('./pages/volunteer/Invitations')) },
          { path: 'messages', element: lazyPage(() => import('./pages/volunteer/Messages')) },
          { path: 'messages/:id', element: lazyPage(() => import('./pages/volunteer/MessageThread')) },
          {
            path: 'my/saved-opportunities',
            element: lazyPage(() => import('./pages/volunteer/SavedOpportunities')),
          },
          {
            path: 'my/saved-organisations',
            element: lazyPage(() => import('./pages/volunteer/SavedOrganisations')),
          },
          { path: 'my/saved-searches', element: lazyPage(() => import('./pages/volunteer/SavedSearches')) },
          { path: 'notifications', element: lazyPage(() => import('./pages/volunteer/Notifications')) },
          { path: 'my/reviews', element: lazyPage(() => import('./pages/volunteer/MyReviews')) },
          { path: 'account/security', element: lazyPage(() => import('./pages/volunteer/AccountSecurity')) },
          {
            path: 'account/notifications',
            element: lazyPage(() => import('./pages/volunteer/AccountNotifications')),
          },
        ],
      },
    ],
  },
];

const organisationRoutes: RouteObject[] = [
  {
    element: <RequireAuth />,
    children: [
      // Deliberately outside RequireOrganisation: this is the page you use when you do
      // not have an organisation yet.
      { path: 'org/new', element: lazyPage(() => import('./pages/org/NewOrganisation')) },
      {
        element: <RequireOrganisation />,
        children: [
          { path: 'org/:orgId/dashboard', element: lazyPage(() => import('./pages/org/OrgDashboard')) },
          { path: 'org/:orgId/profile', element: lazyPage(() => import('./pages/org/OrgProfile')) },
          { path: 'org/:orgId/verification', element: lazyPage(() => import('./pages/org/OrgVerification')) },
          { path: 'org/:orgId/members', element: lazyPage(() => import('./pages/org/OrgMembers')) },
          {
            path: 'org/:orgId/opportunities',
            element: lazyPage(() => import('./pages/org/OrgOpportunities')),
          },
          {
            path: 'org/:orgId/opportunities/new',
            element: lazyPage(() => import('./pages/org/OrgNewOpportunity')),
          },
          {
            path: 'org/:orgId/opportunities/:opportunityId/edit',
            element: lazyPage(() => import('./pages/org/OrgEditOpportunity')),
          },
          {
            path: 'org/:orgId/opportunities/:opportunityId/slots',
            element: lazyPage(() => import('./pages/org/OrgOpportunitySlots')),
          },
          { path: 'org/:orgId/bookings', element: lazyPage(() => import('./pages/org/OrgBookings')) },
          { path: 'org/:orgId/teams', element: lazyPage(() => import('./pages/org/OrgTeams')) },
          { path: 'org/:orgId/volunteers', element: lazyPage(() => import('./pages/org/OrgVolunteers')) },
          { path: 'org/:orgId/invitations', element: lazyPage(() => import('./pages/org/OrgInvitations')) },
          { path: 'org/:orgId/reviews', element: lazyPage(() => import('./pages/org/OrgReviews')) },
          { path: 'org/:orgId/freshness', element: lazyPage(() => import('./pages/org/OrgFreshness')) },
          { path: 'org/:orgId/media', element: lazyPage(() => import('./pages/org/OrgMedia')) },
        ],
      },
    ],
  },
];

const adminRoutes: RouteObject[] = [
  {
    element: <RequireAuth />,
    children: [
      {
        element: <RequireRole role="PLATFORM_ADMIN" />,
        children: [
          { path: 'admin', element: lazyPage(() => import('./pages/admin/AdminHome')) },
          {
            path: 'admin/organisations',
            element: lazyPage(() => import('./pages/admin/AdminOrganisations')),
          },
          {
            path: 'admin/opportunities',
            element: lazyPage(() => import('./pages/admin/AdminOpportunities')),
          },
          {
            path: 'admin/availability-posts',
            element: lazyPage(() => import('./pages/admin/AdminAvailabilityPosts')),
          },
          { path: 'admin/media', element: lazyPage(() => import('./pages/admin/AdminMedia')) },
          { path: 'admin/reports', element: lazyPage(() => import('./pages/admin/AdminReports')) },
          { path: 'admin/reviews', element: lazyPage(() => import('./pages/admin/AdminReviews')) },
          { path: 'admin/users', element: lazyPage(() => import('./pages/admin/AdminUsers')) },
          { path: 'admin/audit', element: lazyPage(() => import('./pages/admin/AdminAudit')) },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    children: [
      ...publicRoutes,
      ...volunteerRoutes,
      ...organisationRoutes,
      ...adminRoutes,
      { path: '*', element: lazyPage(() => import('./pages/misc/NotFound')) },
    ],
  },
]);
