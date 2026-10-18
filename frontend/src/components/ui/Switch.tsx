import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'value'> {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  /** Hides the visible label text while still exposing it to assistive tech. */
  hideLabel?: boolean;
}

/** A boolean toggle exposed as `role="switch"`, for settings that take effect immediately. */
export const Switch = forwardRef<HTMLButtonElement, SwitchProps>(function Switch(
  { checked, onChange, label, hideLabel, className, disabled, ...props },
  ref,
) {
  return (
    <label
      className={cn('inline-flex items-center gap-2 text-sm text-ink', disabled && 'opacity-50', className)}
    >
      <button
        ref={ref}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
          'disabled:cursor-not-allowed',
          checked ? 'bg-accent' : 'bg-border',
        )}
        {...props}
      >
        <span
          aria-hidden="true"
          className={cn(
            'inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-6' : 'translate-x-1',
          )}
        />
      </button>
      <span className={hideLabel ? 'sr-only' : undefined}>{label}</span>
    </label>
  );
});
