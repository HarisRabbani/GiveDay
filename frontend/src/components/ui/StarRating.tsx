import { useState } from 'react';
import { cn } from '../../lib/utils';

export interface StarRatingProps {
  value: number;
  max?: number;
  onChange?: (value: number) => void;
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeClasses = { sm: 'h-4 w-4', md: 'h-5 w-5', lg: 'h-6 w-6' };

function Star({ filled, className }: { filled: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={className}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={filled ? 0 : 1.5}
    >
      <path
        d="M10 1.5l2.6 5.27 5.82.85-4.21 4.1.99 5.8L10 14.9l-5.2 2.62.99-5.8-4.21-4.1 5.82-.85L10 1.5z"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Read-only by default; pass `onChange` to make it an interactive rating input. */
export function StarRating({
  value,
  max = 5,
  onChange,
  label = 'Rating',
  size = 'md',
  className,
}: StarRatingProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const interactive = Boolean(onChange);
  const displayValue = hovered ?? value;

  if (!interactive) {
    return (
      <div
        role="img"
        aria-label={`${label}: ${value} out of ${max} stars`}
        className={cn('flex items-center gap-0.5 text-accent', className)}
      >
        {Array.from({ length: max }, (_, i) => (
          <Star key={i} filled={i < value} className={sizeClasses[size]} />
        ))}
      </div>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('flex items-center gap-0.5 text-accent', className)}
    >
      {Array.from({ length: max }, (_, i) => {
        const starValue = i + 1;
        return (
          <button
            key={starValue}
            type="button"
            role="radio"
            aria-checked={value === starValue}
            aria-label={`${starValue} star${starValue > 1 ? 's' : ''}`}
            onMouseEnter={() => setHovered(starValue)}
            onMouseLeave={() => setHovered(null)}
            onClick={() => onChange?.(starValue)}
            className="rounded"
          >
            <Star filled={starValue <= displayValue} className={sizeClasses[size]} />
          </button>
        );
      })}
    </div>
  );
}
