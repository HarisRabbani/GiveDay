import { useId } from 'react';
import { cn } from '../../lib/utils';

export interface RadioOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface RadioGroupProps {
  name: string;
  legend: string;
  options: RadioOption[];
  value?: string;
  onChange?: (value: string) => void;
  className?: string;
  orientation?: 'vertical' | 'horizontal';
}

export function RadioGroup({
  name,
  legend,
  options,
  value,
  onChange,
  className,
  orientation = 'vertical',
}: RadioGroupProps) {
  const groupId = useId();

  return (
    <fieldset className={className}>
      <legend className="mb-2 text-sm font-medium text-ink">{legend}</legend>
      <div className={cn('flex gap-3', orientation === 'vertical' ? 'flex-col' : 'flex-row flex-wrap')}>
        {options.map((option) => {
          const id = `${groupId}-${option.value}`;
          return (
            <label
              key={option.value}
              htmlFor={id}
              className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink"
            >
              <input
                id={id}
                type="radio"
                name={name}
                value={option.value}
                checked={value === option.value}
                disabled={option.disabled}
                onChange={() => onChange?.(option.value)}
                className="h-4 w-4 border-border text-accent focus:ring-1 focus:ring-accent"
              />
              {option.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
