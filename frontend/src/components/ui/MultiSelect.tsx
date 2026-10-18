import { useId } from 'react';
import { cn } from '../../lib/utils';

export interface MultiSelectOption {
  value: string;
  label: string;
}

export interface MultiSelectProps {
  legend: string;
  options: MultiSelectOption[];
  values: string[];
  onChange: (values: string[]) => void;
  className?: string;
  /** Renders as a wrapping row of toggle chips instead of a checkbox list — for compact filter bars. */
  variant?: 'list' | 'chips';
}

/**
 * A checkbox group presented as either a list or a row of toggle chips. There is no
 * native multi-select control that is both accessible and easy to style, so this is
 * built from checkboxes with a `role="group"` for the accessible name.
 */
export function MultiSelect({
  legend,
  options,
  values,
  onChange,
  className,
  variant = 'list',
}: MultiSelectProps) {
  const groupId = useId();

  function toggle(value: string) {
    onChange(values.includes(value) ? values.filter((v) => v !== value) : [...values, value]);
  }

  if (variant === 'chips') {
    return (
      <fieldset className={className}>
        <legend className="mb-2 text-sm font-medium text-ink">{legend}</legend>
        <div className="flex flex-wrap gap-2">
          {options.map((option) => {
            const checked = values.includes(option.value);
            return (
              <label
                key={option.value}
                className={cn(
                  'cursor-pointer rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
                  checked
                    ? 'border-accent bg-accent-light text-accent-text'
                    : 'border-border text-ink-muted hover:bg-surface',
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(option.value)}
                  className="sr-only"
                />
                {option.label}
              </label>
            );
          })}
        </div>
      </fieldset>
    );
  }

  return (
    <fieldset className={className}>
      <legend className="mb-2 text-sm font-medium text-ink">{legend}</legend>
      <div className="flex flex-col gap-2">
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
                type="checkbox"
                checked={values.includes(option.value)}
                onChange={() => toggle(option.value)}
                className="h-4 w-4 rounded border-border text-accent focus:ring-1 focus:ring-accent"
              />
              {option.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
