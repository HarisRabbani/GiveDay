import clsx, { type ClassValue } from 'clsx';

export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}

/** Formats an ISO date or date-time string as e.g. "18 Sep 2026". Returns a placeholder for null. */
export function formatDate(value: string | null | undefined, placeholder = 'Not set'): string {
  if (!value) return placeholder;
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Formats an ISO date-time string as e.g. "18 Sep 2026, 14:05". Returns a placeholder for null. */
export function formatDateTime(value: string | null | undefined, placeholder = 'Not set'): string {
  if (!value) return placeholder;
  return new Date(value).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Turns a SCREAMING_SNAKE_CASE enum constant into readable copy, e.g. "PENDING_APPROVAL" -> "Pending approval". */
export function formatEnumLabel(value: string): string {
  const lower = value.toLowerCase().replace(/_/g, ' ');
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}
