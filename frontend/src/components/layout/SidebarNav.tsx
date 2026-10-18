import { NavLink } from 'react-router-dom';
import { cn } from '../../lib/utils';

export interface SidebarNavItem {
  to: string;
  label: string;
  end?: boolean;
}

export interface SidebarNavProps {
  items: SidebarNavItem[];
  className?: string;
}

/** Used by the volunteer, organisation and admin areas for their section navigation. */
export function SidebarNav({ items, className }: SidebarNavProps) {
  return (
    <nav aria-label="Section navigation" className={cn('flex flex-col gap-1', className)}>
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            cn(
              'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'bg-accent-light text-accent-text'
                : 'text-ink-muted hover:bg-surface hover:text-ink',
            )
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
