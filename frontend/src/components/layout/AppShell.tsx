import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, Outlet } from 'react-router-dom';
import { notificationsApi } from '../../api/notifications';
import { useAuth } from '../../lib/auth';
import { Avatar } from '../ui/Avatar';
import { Container } from './Container';

function BellIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      className={className}
      aria-hidden="true"
    >
      <path
        d="M5 8a5 5 0 0110 0c0 3.5 1.2 4.8 1.7 5.3H3.3C3.8 12.8 5 11.5 5 8z"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M8.3 16a1.8 1.8 0 003.4 0" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Anything above this is shown as "9+", so the badge cannot stretch the header. */
const MAX_BADGE_COUNT = 9;

/**
 * The bell, with a count of what is waiting.
 *
 * <p>A bare number floating beside an icon tells a screen-reader user nothing, so the count
 * is announced in words and the digits themselves are hidden from the accessibility tree.
 */
function NotificationBell() {
  const { data } = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => notificationsApi.unreadCount(),
    // Enough to feel live without hammering the server; a notification is not urgent to
    // the second.
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  const count = data?.count ?? 0;
  const label = count === 0 ? 'Notifications' : `Notifications, ${count} unread`;

  return (
    <Link
      to="/notifications"
      aria-label={label}
      data-testid="notification-bell"
      className="relative rounded-full p-2 text-ink-muted hover:bg-surface hover:text-ink"
    >
      <BellIcon className="h-5 w-5" />
      {count > 0 && (
        <span
          data-testid="notification-badge"
          aria-hidden="true"
          className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-accent px-1 text-[0.625rem] font-semibold leading-none text-white"
        >
          {count > MAX_BADGE_COUNT ? `${MAX_BADGE_COUNT}+` : count}
        </span>
      )}
    </Link>
  );
}

const primaryLinkClasses = 'text-sm font-medium text-ink-muted hover:text-ink';
const primaryButtonClasses =
  'inline-flex h-9 items-center justify-center rounded-lg bg-accent px-4 text-sm font-medium text-white hover:bg-accent-hover';

export function AppShell() {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <header className="border-b border-border bg-white">
        <Container className="flex h-16 items-center justify-between">
          <Link to="/" className="text-lg font-semibold text-ink">
            GiveDay
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
            <Link to="/opportunities" className={primaryLinkClasses}>
              Find opportunities
            </Link>
          </nav>

          <div className="flex items-center gap-3">
            {user ? (
              <>
                <NotificationBell />
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setMenuOpen((open) => !open)}
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    aria-label="Account menu"
                    className="flex items-center gap-2 rounded-full"
                  >
                    <Avatar name={user.displayName} size="sm" />
                  </button>
                  {menuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 z-20 mt-2 w-48 rounded-lg border border-border bg-white py-1 shadow-card-hover"
                    >
                      <Link
                        role="menuitem"
                        to="/dashboard"
                        className="block px-4 py-2 text-sm text-ink hover:bg-surface"
                        onClick={() => setMenuOpen(false)}
                      >
                        Dashboard
                      </Link>
                      <Link
                        role="menuitem"
                        to="/profile"
                        className="block px-4 py-2 text-sm text-ink hover:bg-surface"
                        onClick={() => setMenuOpen(false)}
                      >
                        Profile
                      </Link>
                      <button
                        role="menuitem"
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          void logout();
                        }}
                        className="block w-full px-4 py-2 text-left text-sm text-ink hover:bg-surface"
                      >
                        Sign out
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <Link to="/signin" className={primaryLinkClasses}>
                  Sign in
                </Link>
                <Link to="/register" className={primaryButtonClasses}>
                  Register
                </Link>
              </>
            )}
          </div>
        </Container>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-border bg-white">
        <Container className="flex flex-col gap-2 py-8 text-sm text-ink-subtle sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {new Date().getFullYear()} GiveDay. All rights reserved.</p>
          <nav aria-label="Footer" className="flex gap-4">
            <Link to="/opportunities" className="hover:text-ink">
              Find opportunities
            </Link>
            <Link to={user ? '/org/new' : '/signin?next=%2Forg%2Fnew'} className="hover:text-ink">
              Register an organisation
            </Link>
          </nav>
        </Container>
      </footer>
    </div>
  );
}
