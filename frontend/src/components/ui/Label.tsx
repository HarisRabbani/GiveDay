import type { LabelHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export type LabelProps = LabelHTMLAttributes<HTMLLabelElement>;

/**
 * A form label.
 *
 * Deliberately renders nothing but the label text: the "required" marker lives in
 * `FormField` alongside it rather than inside the element, so the control's accessible
 * name is exactly the label and never "Email address*".
 */
export function Label({ className, children, ...props }: LabelProps) {
  return (
    <label className={cn('text-sm font-medium text-ink', className)} {...props}>
      {children}
    </label>
  );
}
