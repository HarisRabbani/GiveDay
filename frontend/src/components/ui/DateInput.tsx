import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export type DateInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

/** A native date picker, styled to match the rest of the form controls. Value/onChange use `YYYY-MM-DD` strings. */
export const DateInput = forwardRef<HTMLInputElement, DateInputProps>(function DateInput(
  { className, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      type="date"
      className={cn(
        'block w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-ink',
        'focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent',
        'aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-danger',
        'disabled:cursor-not-allowed disabled:bg-surface disabled:text-ink-subtle',
        className,
      )}
      {...props}
    />
  );
});
