import { Link } from 'react-router-dom';
import { mediaApi } from '../../api/media';
import type { OpportunityCardResponse } from '../../api/search';
import { Badge } from '../ui/Badge';
import { StarRating } from '../ui/StarRating';
import { cn } from '../../lib/utils';
import {
  formatCost,
  formatDate,
  formatDistance,
  formatDuration,
  formatGroupSize,
  formatTimeRange,
} from '../../lib/format';

export interface OpportunityResultCardProps {
  opportunity: OpportunityCardResponse;
  onToggleFavourite?: (opportunityId: string, nextFavourited: boolean) => void;
  highlighted?: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className="h-5 w-5"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.5}
    >
      <path
        d="M10 17s-6.2-3.9-8.4-7.7C.3 6.7 1.6 3.5 4.6 3c1.9-.3 3.7.6 4.9 2.2C10.7 3.6 12.5 2.7 14.4 3c3 .5 4.3 3.7 3 6.3C15.2 13.1 10 17 10 17z"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Human wording for the environment enum, so a card never shows a constant. */
const environmentLabels: Record<string, string> = {
  INDOOR: 'Indoor',
  OUTDOOR: 'Outdoor',
  MIXED: 'Indoor & outdoor',
  REMOTE: 'Remote',
};

export function OpportunityResultCard({
  opportunity,
  onToggleFavourite,
  highlighted,
  onMouseEnter,
  onMouseLeave,
}: OpportunityResultCardProps) {
  const distanceLabel = formatDistance(opportunity.distanceKm);

  return (
    <div
      data-testid="opportunity-card"
      role="listitem"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={cn(
        'flex flex-col overflow-hidden rounded-lg border bg-white shadow-card transition-shadow hover:shadow-card-hover sm:flex-row',
        highlighted ? 'border-accent ring-1 ring-accent' : 'border-border',
      )}
    >
      <Link
        to={`/opportunities/${opportunity.id}`}
        tabIndex={-1}
        aria-hidden="true"
        className="block h-40 shrink-0 bg-surface sm:h-auto sm:w-48"
      >
        {opportunity.primaryImageMediaId ? (
          <img
            src={mediaApi.thumbnailUrl(opportunity.primaryImageMediaId)}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-ink-subtle">
            <span className="text-xs">No image</span>
          </div>
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-ink">
              <Link to={`/opportunities/${opportunity.id}`} className="hover:underline">
                {opportunity.title}
              </Link>
            </h3>
            <div className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-muted">
              <span>{opportunity.organisation.name}</span>
              {opportunity.organisation.verified && (
                <Badge tone="accent" aria-label="Verified organisation">
                  Verified
                </Badge>
              )}
            </div>
          </div>
          {onToggleFavourite && (
            <button
              type="button"
              aria-pressed={opportunity.favourited}
              aria-label={opportunity.favourited ? 'Remove from favourites' : 'Add to favourites'}
              onClick={() => onToggleFavourite(opportunity.id, !opportunity.favourited)}
              className={cn(
                'shrink-0 rounded-full p-1.5 hover:bg-surface',
                opportunity.favourited ? 'text-danger' : 'text-ink-subtle',
              )}
            >
              <HeartIcon filled={opportunity.favourited} />
            </button>
          )}
        </div>

        <p className="line-clamp-2 text-sm text-ink-muted">{opportunity.summary}</p>

        <div className="flex flex-wrap gap-1.5">
          {opportunity.activityTypes.slice(0, 3).map((activity) => (
            <Badge key={activity.id}>{activity.label}</Badge>
          ))}
          {opportunity.costType === 'FREE' && <Badge tone="success">Free</Badge>}
          {opportunity.corporateFriendly && <Badge tone="neutral">Corporate-friendly</Badge>}
          {/* Whether the work is demanding, and whether it is outdoors, are two of the first
              things a volunteer wants to know — worth a glance rather than a click. */}
          <Badge tone="neutral">{opportunity.physicalLevel.label}</Badge>
          <Badge tone="neutral">{environmentLabels[opportunity.environment]}</Badge>
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-ink-subtle">
          <span>{opportunity.remote ? 'Remote' : (opportunity.city ?? 'Location TBC')}</span>
          {distanceLabel && <span>{distanceLabel}</span>}
          {opportunity.nextSlot && (
            <>
              <span>{formatDate(opportunity.nextSlot.date)}</span>
              <span>{formatTimeRange(opportunity.nextSlot.startTime, opportunity.nextSlot.endTime)}</span>
              <span>{formatDuration(opportunity.nextSlot.durationMinutes)}</span>
            </>
          )}
          <span>{formatGroupSize(opportunity.minGroupSize, opportunity.maxGroupSize)}</span>
          {opportunity.availableSlotCount > 0 ? (
            <span>
              {opportunity.availableSlotCount} date{opportunity.availableSlotCount === 1 ? '' : 's'} available
            </span>
          ) : (
            <span>Fully booked</span>
          )}
          {/* "Is there room for the four of us on that date?" answered here rather than two
              pages later. */}
          {opportunity.nextSlot && opportunity.nextSlot.remainingCapacity > 0 && (
            <span>
              {opportunity.nextSlot.remainingCapacity} place
              {opportunity.nextSlot.remainingCapacity === 1 ? '' : 's'} left
            </span>
          )}
          <span>{formatCost(opportunity.costType, opportunity.costAmount)}</span>
        </div>

        {opportunity.ratingAverage !== null && (
          <div className="flex items-center gap-1.5 text-xs text-ink-subtle">
            <StarRating value={Math.round(opportunity.ratingAverage)} size="sm" label="Average rating" />
            <span>
              {opportunity.ratingAverage.toFixed(1)} ({opportunity.ratingCount})
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
