import { useId } from 'react';
import { cn } from '../../lib/utils';

export interface RangeSliderProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  /** Formats the current value for the visible readout, e.g. `(v) => `${v} km``. */
  formatValue?: (value: number) => string;
  className?: string;
}

/** A single-handle range input with a visible current-value readout next to the label. */
export function RangeSlider({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  formatValue,
  className,
}: RangeSliderProps) {
  const id = useId();

  return (
    <div className={cn('w-full', className)}>
      <div className="mb-2 flex items-center justify-between">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
        </label>
        <span className="text-sm text-ink-muted">{formatValue ? formatValue(value) : value}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-border accent-accent"
      />
    </div>
  );
}
