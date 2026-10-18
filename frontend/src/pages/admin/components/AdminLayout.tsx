import type { ReactNode } from 'react';
import { Container } from '../../../components/layout/Container';
import { PageHeader } from '../../../components/layout/PageHeader';
import { SidebarNav } from '../../../components/layout/SidebarNav';

const NAV_ITEMS = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/organisations', label: 'Organisations' },
  { to: '/admin/opportunities', label: 'Opportunities' },
  { to: '/admin/availability-posts', label: 'Availability posts' },
  { to: '/admin/media', label: 'Media' },
  { to: '/admin/reports', label: 'Reports' },
  { to: '/admin/reviews', label: 'Reviews' },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/audit', label: 'Audit trail' },
];

export interface AdminLayoutProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}

/** Shared shell for every platform admin page: section navigation plus a page header. */
export function AdminLayout({ title, description, actions, children }: AdminLayoutProps) {
  return (
    <Container className="py-8">
      <div className="flex flex-col gap-8 md:flex-row">
        <SidebarNav items={NAV_ITEMS} className="shrink-0 md:w-56" />
        <div className="min-w-0 flex-1">
          <PageHeader title={title} description={description} actions={actions} />
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </Container>
  );
}
