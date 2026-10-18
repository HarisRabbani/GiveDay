import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface TabItem {
  value: string;
  label: string;
  panel: ReactNode;
  disabled?: boolean;
}

export interface TabsProps {
  items: TabItem[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

/** Accessible tabs: roving tabindex, arrow-key navigation, correct tab/tabpanel wiring. */
export function Tabs({ items, value, onChange, className }: TabsProps) {
  const baseId = useId();
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const enabled = items.filter((item) => !item.disabled);

  function focusAndSelect(targetValue: string) {
    onChange(targetValue);
    tabRefs.current[targetValue]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const currentIndex = enabled.findIndex((item) => item.value === value);
    if (currentIndex === -1) return;

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      focusAndSelect(enabled[(currentIndex + 1) % enabled.length].value);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      focusAndSelect(enabled[(currentIndex - 1 + enabled.length) % enabled.length].value);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusAndSelect(enabled[0].value);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusAndSelect(enabled[enabled.length - 1].value);
    }
  }

  const activeItem = items.find((item) => item.value === value);

  return (
    <div className={className}>
      <div
        role="tablist"
        aria-orientation="horizontal"
        onKeyDown={handleKeyDown}
        className="flex gap-1 border-b border-border"
      >
        {items.map((item) => {
          const selected = item.value === value;
          return (
            <button
              key={item.value}
              ref={(el) => {
                tabRefs.current[item.value] = el;
              }}
              role="tab"
              type="button"
              id={`${baseId}-tab-${item.value}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${item.value}`}
              tabIndex={selected ? 0 : -1}
              disabled={item.disabled}
              onClick={() => onChange(item.value)}
              className={cn(
                'border-b-2 px-4 py-2 text-sm font-medium transition-colors',
                selected ? 'border-accent text-accent' : 'border-transparent text-ink-muted hover:text-ink',
                'disabled:cursor-not-allowed disabled:opacity-50',
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      {activeItem && (
        <div
          role="tabpanel"
          id={`${baseId}-panel-${activeItem.value}`}
          aria-labelledby={`${baseId}-tab-${activeItem.value}`}
          tabIndex={0}
          className="pt-4"
        >
          {activeItem.panel}
        </div>
      )}
    </div>
  );
}
