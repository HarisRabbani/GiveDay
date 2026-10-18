import { format, parseISO } from 'date-fns';
import type { CostType } from '../api/types';

/** Formats an ISO `YYYY-MM-DD` date as e.g. "Fri 19 Sep 2026". */
export function formatDate(isoDate: string): string {
  try {
    return format(parseISO(isoDate), 'EEE d MMM yyyy');
  } catch {
    return isoDate;
  }
}

/** Formats a `HH:mm:ss` time as `HH:mm`. */
export function formatTime(time: string): string {
  return time.slice(0, 5);
}

export function formatTimeRange(startTime: string, endTime: string): string {
  return `${formatTime(startTime)}–${formatTime(endTime)}`;
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours} hr${hours > 1 ? 's' : ''}`;
  return `${hours} hr${hours > 1 ? 's' : ''} ${mins} min`;
}

export function formatDistance(distanceKm: number | null): string | null {
  if (distanceKm === null) return null;
  if (distanceKm < 1) return `${Math.round(distanceKm * 1000)} m away`;
  return `${distanceKm.toFixed(1)} km away`;
}

export function formatGroupSize(min: number, max: number): string {
  if (min === max) return `${min} ${min === 1 ? 'person' : 'people'}`;
  return `${min}–${max} people`;
}

const currencyFormatter = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

export function formatCost(costType: CostType, costAmount: number | null): string {
  switch (costType) {
    case 'FREE':
      return 'Free';
    case 'OPTIONAL_DONATION':
      return 'Free (donations welcome)';
    case 'PER_PERSON':
      return costAmount !== null ? `${currencyFormatter.format(costAmount)} per person` : 'Paid';
    case 'PER_GROUP':
      return costAmount !== null ? `${currencyFormatter.format(costAmount)} per group` : 'Paid';
    case 'OTHER':
    default:
      return costAmount !== null ? currencyFormatter.format(costAmount) : 'Paid';
  }
}

export function formatEnvironment(environment: string): string {
  switch (environment) {
    case 'INDOOR':
      return 'Indoor';
    case 'OUTDOOR':
      return 'Outdoor';
    case 'MIXED':
      return 'Indoor and outdoor';
    case 'REMOTE':
      return 'Remote';
    default:
      return environment;
  }
}
