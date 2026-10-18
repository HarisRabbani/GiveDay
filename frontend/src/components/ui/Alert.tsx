import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export type AlertVariant = 'info' | 'success' | 'warning' | 'error';

export interface AlertProps extends HTMLAttributes<HTMLDivElement> {
  variant?: AlertVariant;
  title?: string;
}

const variantClasses: Record<AlertVariant, string> = {
  info: 'bg-accent-light text-accent-text border-accent-light',
  success: 'bg-success-light text-success border-success-light',
  warning: 'bg-warning-light text-warning border-warning-light',
  error: 'bg-danger-light text-danger border-danger-light',
};

export function Alert({ className, variant = 'info', title, children, ...props }: AlertProps) {
  return (
    <div
      role="alert"
      className={cn('rounded-lg border px-4 py-3 text-sm', variantClasses[variant], className)}
      {...props}
    >
      {title && <p className="font-medium">{title}</p>}
      {children && <div className={title ? 'mt-1' : undefined}>{children}</div>}
    </div>
  );
}
