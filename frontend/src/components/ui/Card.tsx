import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export type CardProps = HTMLAttributes<HTMLDivElement>;

export function Card({ className, ...props }: CardProps) {
  return (
    <div
      // `min-w-0` matters when a card is a grid or flex item: without it the item's
      // default `min-width: auto` refuses to shrink below the card's longest word, and
      // the whole page scrolls sideways on a narrow screen.
      className={cn('min-w-0 rounded-lg border border-border bg-white p-5 shadow-card', className)}
      {...props}
    />
  );
}
