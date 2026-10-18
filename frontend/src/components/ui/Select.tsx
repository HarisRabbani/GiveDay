import { forwardRef, type SelectHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, children, ...props },
  ref,
) {
  return (
    <select
      ref={ref}
      className={cn(
        'block w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-ink',
        'focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent',
        'aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-danger',
        'disabled:cursor-not-allowed disabled:bg-surface disabled:text-ink-subtle',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
});
