import { cn } from '../../lib/utils';

const sizeClasses = {
  sm: 'h-4 w-4 border-2',
  md: 'h-6 w-6 border-2',
  lg: 'h-10 w-10 border-[3px]',
};

export interface SpinnerProps {
  size?: keyof typeof sizeClasses;
  className?: string;
  'aria-hidden'?: boolean;
  label?: string;
}

export function Spinner({ size = 'md', className, label = 'Loading', ...props }: SpinnerProps) {
  return (
    <span
      role={props['aria-hidden'] ? undefined : 'status'}
      aria-label={props['aria-hidden'] ? undefined : label}
      className={cn(
        'inline-block animate-spin rounded-full border-current border-t-transparent text-current',
        sizeClasses[size],
        className,
      )}
      {...props}
    />
  );
}
