import { forwardRef, type TextareaHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, rows = 4, ...props },
  ref,
) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      className={cn(
        'block w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-ink placeholder:text-ink-subtle',
        'focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent',
        'aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-danger',
        'disabled:cursor-not-allowed disabled:bg-surface disabled:text-ink-subtle',
        className,
      )}
      {...props}
    />
  );
});
