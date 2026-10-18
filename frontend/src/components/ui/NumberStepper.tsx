import { useId } from 'react';
import { cn } from '../../lib/utils';

export interface NumberStepperProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
  hideLabel?: boolean;
  /** Placed on the number input itself, so tests can drive the real control. */
  testId?: string;
}

/** A labelled +/- stepper for small bounded counts, e.g. group size. */
export function NumberStepper({
  label,
  value,
  onChange,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  step = 1,
  className,
  hideLabel,
  testId,
}: NumberStepperProps) {
  const inputId = useId();

  function clamp(next: number): number {
    return Math.min(max, Math.max(min, next));
  }

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <label htmlFor={inputId} className={hideLabel ? 'sr-only' : 'text-sm font-medium text-ink'}>
        {label}
      </label>
      <div className="inline-flex items-center rounded-lg border border-border">
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          onClick={() => onChange(clamp(value - step))}
          disabled={value <= min}
          className="flex h-9 w-9 items-center justify-center text-ink-muted hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
        >
          &minus;
        </button>
        <input
          id={inputId}
          data-testid={testId}
          type="number"
          inputMode="numeric"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(event) => {
            const parsed = Number(event.target.value);
            if (!Number.isNaN(parsed)) onChange(clamp(parsed));
          }}
          className="h-9 w-14 border-x border-border text-center text-sm text-ink [appearance:textfield] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <button
          type="button"
          aria-label={`Increase ${label}`}
          onClick={() => onChange(clamp(value + step))}
          disabled={value >= max}
          className="flex h-9 w-9 items-center justify-center text-ink-muted hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
        >
          +
        </button>
      </div>
    </div>
  );
}
