import { cloneElement, useId, useState, type ReactElement } from 'react';
import { cn } from '../../lib/utils';

interface TriggerProps {
  'aria-describedby'?: string;
  onFocus?: () => void;
  onBlur?: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export interface TooltipProps {
  content: string;
  children: ReactElement<TriggerProps>;
  className?: string;
}

/** Shown on hover AND keyboard focus, so it's usable without a mouse. */
export function Tooltip({ content, children, className }: TooltipProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);

  const trigger = cloneElement(children, {
    'aria-describedby': id,
    onFocus: () => setVisible(true),
    onBlur: () => setVisible(false),
    onMouseEnter: () => setVisible(true),
    onMouseLeave: () => setVisible(false),
  });

  return (
    <span className="relative inline-flex">
      {trigger}
      <span
        id={id}
        role="tooltip"
        className={cn(
          'pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs text-white transition-opacity',
          visible ? 'opacity-100' : 'opacity-0',
          className,
        )}
      >
        {content}
      </span>
    </span>
  );
}
