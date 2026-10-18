import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { className, label, id, ...props },
  ref,
) {
  return (
    <label htmlFor={id} className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink">
      <input
        ref={ref}
        id={id}
        type="checkbox"
        className={cn('h-4 w-4 rounded border-border text-accent focus:ring-1 focus:ring-accent', className)}
        {...props}
      />
      {label}
    </label>
  );
});
