import { Outlet } from 'react-router-dom';
import { Container } from './Container';
import { SidebarNav, type SidebarNavItem } from './SidebarNav';

const NAV_ITEMS: SidebarNavItem[] = [
  { to: '/dashboard', label: 'Dashboard', end: true },
  { to: '/profile', label: 'Profile' },
  { to: '/my/availability-posts', label: 'Availability posts' },
  { to: '/my/bookings', label: 'Bookings' },
  { to: '/my/bookings/upcoming', label: 'Upcoming' },
  { to: '/my/history', label: 'History' },
  { to: '/my/invitations', label: 'Invitations' },
  { to: '/messages', label: 'Messages' },
  { to: '/my/saved-opportunities', label: 'Saved opportunities' },
  { to: '/my/saved-organisations', label: 'Saved organisations' },
  { to: '/my/saved-searches', label: 'Saved searches' },
  { to: '/notifications', label: 'Notifications' },
  { to: '/my/reviews', label: 'Reviews' },
  { to: '/account/security', label: 'Account & security' },
  { to: '/account/notifications', label: 'Notification settings' },
];

/** Shared chrome for the signed-in volunteer area: a section sidebar beside the page content. */
export function VolunteerLayout() {
  return (
    <Container className="grid gap-8 py-10 lg:grid-cols-[16rem_1fr]">
      <SidebarNav items={NAV_ITEMS} className="lg:sticky lg:top-8 lg:self-start" />
      <div className="min-w-0">
        <Outlet />
      </div>
    </Container>
  );
}
