import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { conversationsApi } from '../../api/conversations';
import { isApiError } from '../../api/errors';
import { favouritesApi } from '../../api/favourites';
import { mediaApi } from '../../api/media';
import { opportunitiesApi, type OpportunityDetailResponse } from '../../api/opportunities';
import { reviewsApi } from '../../api/reviews';
import { BookingPanel } from '../../components/opportunities/BookingPanel';
import { VenueMap } from '../../components/map/VenueMap';
import { ReviewsSummary } from '../../components/reviews/ReviewsSummary';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Container } from '../../components/layout/Container';
import { ErrorState } from '../../components/ui/ErrorState';
import { Modal } from '../../components/ui/Modal';
import { Skeleton } from '../../components/ui/Skeleton';
import { StarRating } from '../../components/ui/StarRating';
import { Textarea } from '../../components/ui/Textarea';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../lib/auth';
import {
  formatCost,
  formatDate,
  formatDuration,
  formatEnvironment,
  formatGroupSize,
  formatTimeRange,
} from '../../lib/format';

function ShareIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M13 7V4l5 5-5 5v-3H9a5 5 0 00-5 5v-1a7 7 0 017-7h2z" strokeLinejoin="round" />
    </svg>
  );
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

function ContactOrganisationModal({
  opportunityId,
  organisationName,
  open,
  onClose,
}: {
  opportunityId: string;
  organisationName: string;
  open: boolean;
  onClose: () => void;
}) {
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const conversation = await conversationsApi.start({ opportunityId, message: message || undefined });
      setSent(true);
      setTimeout(() => navigate(`/messages/${conversation.id}`), 800);
    } catch (caught) {
      setError(
        isApiError(caught)
          ? (caught.detail ?? caught.message)
          : 'Could not send your message. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Message ${organisationName}`}>
      {sent ? (
        <Alert variant="success">Your message has been sent. Taking you to the conversation&hellip;</Alert>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <Alert variant="error">{error}</Alert>}
          <div className="space-y-1.5">
            <label htmlFor="contact-message" className="text-sm font-medium text-ink">
              Your message
            </label>
            <Textarea
              id="contact-message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder={`Ask ${organisationName} a question about this opportunity`}
              rows={5}
            />
          </div>
          <Button type="submit" className="w-full" loading={submitting}>
            Send message
          </Button>
        </form>
      )}
    </Modal>
  );
}

function DetailSkeleton() {
  return (
    <Container className="py-10">
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="mt-4 h-64 w-full" />
      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="h-80" />
      </div>
    </Container>
  );
}

export default function OpportunityDetail() {
  const { id = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const [contactOpen, setContactOpen] = useState(false);

  const opportunityQuery = useQuery({
    queryKey: ['opportunity', id],
    queryFn: () => opportunitiesApi.get(id),
    enabled: Boolean(id),
  });

  const reviewsQuery = useQuery({
    queryKey: ['opportunity', id, 'reviews'],
    queryFn: () => reviewsApi.forOpportunity(id),
    enabled: Boolean(id),
  });

  const favouriteMutation = useMutation({
    mutationFn: (nextFavourited: boolean) =>
      nextFavourited ? favouritesApi.addOpportunity(id) : favouritesApi.removeOpportunity(id),
    onMutate: async (nextFavourited: boolean) => {
      queryClient.setQueryData<OpportunityDetailResponse>(['opportunity', id], (old) =>
        old ? { ...old, favourited: nextFavourited } : old,
      );
    },
    onError: (_error, nextFavourited) => {
      queryClient.setQueryData<OpportunityDetailResponse>(['opportunity', id], (old) =>
        old ? { ...old, favourited: !nextFavourited } : old,
      );
      showToast({ title: 'Could not update your favourites', variant: 'error' });
    },
  });

  function toggleFavourite() {
    if (!opportunityQuery.data) return;
    if (!user) {
      const next = encodeURIComponent(`${location.pathname}${location.search}`);
      navigate(`/signin?next=${next}`);
      return;
    }
    favouriteMutation.mutate(!opportunityQuery.data.favourited);
  }

  /**
   * Shares the page.
   *
   * <p>The Web Share API is the right thing on a phone — it opens the system sheet, so the
   * volunteer can send the link wherever they already talk to people. It is absent on most
   * desktop browsers, and both it and the clipboard are unavailable in an insecure context,
   * so each step is feature-detected and there is a final fallback that always works.
   */
  async function shareOpportunity() {
    const opportunity = opportunityQuery.data;
    if (!opportunity) return;

    const url = window.location.href;
    const shareData = {
      title: opportunity.title,
      text: `${opportunity.title} with ${opportunity.organisation.name}`,
      url,
    };

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(shareData);
        return;
      } catch (error) {
        // Dismissing the share sheet rejects, and that is not a failure worth reporting.
        if (error instanceof DOMException && error.name === 'AbortError') return;
        // Anything else falls through to the clipboard.
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        showToast({ title: 'Link copied', variant: 'success' });
        return;
      } catch {
        // Blocked clipboard permission; fall through.
      }
    }

    // Neither is available — show the link so it can still be copied by hand rather than
    // leaving the button doing nothing.
    showToast({
      title: 'Copy this link to share',
      description: url,
      variant: 'info',
    });
  }

  if (opportunityQuery.isLoading) return <DetailSkeleton />;

  if (opportunityQuery.isError || !opportunityQuery.data) {
    return (
      <Container className="py-16">
        <ErrorState
          title="We couldn't load this opportunity"
          description="It may have been removed, or there was a problem reaching the server."
          onRetry={() => opportunityQuery.refetch()}
        />
      </Container>
    );
  }

  const opportunity = opportunityQuery.data;

  return (
    <Container className="py-8">
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-ink-subtle">
        <Link to="/opportunities" className="hover:text-ink hover:underline">
          Opportunities
        </Link>
      </nav>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1
            data-testid="opportunity-title"
            className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
          >
            {opportunity.title}
          </h1>
          {/* The organisation's own one-line description of the session, which until now was
              shown on the search card but dropped on the page it belongs to. */}
          {opportunity.summary && <p className="mt-2 text-ink-muted">{opportunity.summary}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
            <Link
              to={`/organisations/${opportunity.organisation.slug}`}
              className="font-medium text-ink hover:underline"
            >
              {opportunity.organisation.name}
            </Link>
            {opportunity.organisation.verified && <Badge tone="accent">Verified</Badge>}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {opportunity.activityTypes.map((activity) => (
              <Badge key={activity.id}>{activity.label}</Badge>
            ))}
            {opportunity.causeTypes.map((cause) => (
              <Badge key={cause.id} tone="neutral">
                {cause.label}
              </Badge>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={opportunity.favourited}
            aria-label={opportunity.favourited ? 'Remove from favourites' : 'Add to favourites'}
            onClick={toggleFavourite}
            className={`flex shrink-0 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-surface ${
              opportunity.favourited ? 'text-danger' : 'text-ink-muted'
            }`}
          >
            <HeartIcon filled={opportunity.favourited} />
            {opportunity.favourited ? 'Saved' : 'Save'}
          </button>
          <button
            type="button"
            onClick={shareOpportunity}
            data-testid="share-opportunity"
            aria-label={`Share ${opportunity.title}`}
            className="flex shrink-0 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-ink-muted hover:bg-surface"
          >
            <ShareIcon />
            Share
          </button>
        </div>
      </div>

      {opportunity.ratingAverage !== null && (
        <div className="mt-3 flex items-center gap-2 text-sm text-ink-muted">
          <StarRating value={Math.round(opportunity.ratingAverage)} label="Average rating" />
          <span>
            {opportunity.ratingAverage.toFixed(1)} ({opportunity.ratingCount} review
            {opportunity.ratingCount === 1 ? '' : 's'})
          </span>
        </div>
      )}

      {opportunity.images.length > 0 && (
        <div className="mt-6 flex gap-2 overflow-x-auto">
          {opportunity.images.map((image) => (
            <img
              key={image.id}
              src={mediaApi.fileUrl(image.mediaId)}
              alt={image.caption ?? opportunity.title}
              className="h-56 w-80 shrink-0 rounded-lg object-cover"
            />
          ))}
        </div>
      )}

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-10">
          <section aria-labelledby="about-heading">
            <h2 id="about-heading" className="text-lg font-semibold text-ink">
              About this opportunity
            </h2>
            <p className="mt-2 whitespace-pre-line text-sm text-ink-muted">{opportunity.description}</p>
            {opportunity.whatYouWillDo && (
              <>
                <h3 className="mt-4 text-sm font-semibold text-ink">What you&apos;ll do</h3>
                <p className="mt-1 whitespace-pre-line text-sm text-ink-muted">{opportunity.whatYouWillDo}</p>
              </>
            )}
            {opportunity.impactDescription && (
              <>
                <h3 className="mt-4 text-sm font-semibold text-ink">The impact</h3>
                <p className="mt-1 whitespace-pre-line text-sm text-ink-muted">
                  {opportunity.impactDescription}
                </p>
              </>
            )}
          </section>

          <section aria-labelledby="availability-heading">
            <h2 id="availability-heading" className="text-lg font-semibold text-ink">
              Availability
            </h2>
            {opportunity.upcomingSlots.length === 0 ? (
              <p className="mt-2 text-sm text-ink-muted">There are no upcoming dates at the moment.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
                {opportunity.upcomingSlots.map((slot) => (
                  <li
                    key={slot.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                  >
                    <span className="font-medium text-ink">{formatDate(slot.date)}</span>
                    <span className="text-ink-muted">{formatTimeRange(slot.startTime, slot.endTime)}</span>
                    <span className="text-ink-muted">{formatDuration(slot.durationMinutes)}</span>
                    <span className="text-ink-muted">
                      {slot.remainingCapacity > 0 ? `${slot.remainingCapacity} spaces left` : 'Full'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="requirements-heading">
            <h2 id="requirements-heading" className="text-lg font-semibold text-ink">
              What to expect
            </h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-medium text-ink">Physical level</dt>
                <dd className="text-ink-muted">{opportunity.physicalLevel.label}</dd>
              </div>
              <div>
                <dt className="font-medium text-ink">Minimum age</dt>
                <dd className="text-ink-muted">
                  {opportunity.minimumAge}
                  {opportunity.under18WithAdult ? ' (under 18s with an adult)' : ''}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-ink">DBS check</dt>
                <dd className="text-ink-muted">{opportunity.dbsRequired ? 'Required' : 'Not required'}</dd>
              </div>
              <div>
                <dt className="font-medium text-ink">Training</dt>
                <dd className="text-ink-muted">
                  {opportunity.trainingDetails ||
                    (opportunity.trainingRequired ? 'Provided on the day' : 'None required')}
                </dd>
              </div>
              {opportunity.requiredSkills.length > 0 && (
                <div>
                  <dt className="font-medium text-ink">Skills needed</dt>
                  <dd className="text-ink-muted">{opportunity.requiredSkills.join(', ')}</dd>
                </div>
              )}
              {opportunity.optionalSkills.length > 0 && (
                <div>
                  <dt className="font-medium text-ink">Skills that help</dt>
                  <dd className="text-ink-muted">{opportunity.optionalSkills.join(', ')}</dd>
                </div>
              )}
              {opportunity.equipmentProvided && (
                <div>
                  <dt className="font-medium text-ink">Equipment and PPE provided</dt>
                  <dd className="text-ink-muted">{opportunity.equipmentProvided}</dd>
                </div>
              )}
              {opportunity.whatToBring && (
                <div>
                  <dt className="font-medium text-ink">What to bring</dt>
                  <dd className="text-ink-muted">{opportunity.whatToBring}</dd>
                </div>
              )}
              {opportunity.whatWeProvide && (
                <div>
                  <dt className="font-medium text-ink">What&apos;s provided</dt>
                  <dd className="text-ink-muted">{opportunity.whatWeProvide}</dd>
                </div>
              )}
            </dl>
          </section>

          <section aria-labelledby="venue-heading">
            <h2 id="venue-heading" className="text-lg font-semibold text-ink">
              Venue
            </h2>
            {opportunity.remote ? (
              <p className="mt-2 text-sm text-ink-muted">This opportunity takes place remotely.</p>
            ) : (
              <>
                <p className="mt-2 text-sm text-ink-muted">
                  {[
                    opportunity.venueName,
                    opportunity.addressLine1,
                    opportunity.addressLine2,
                    opportunity.city,
                    opportunity.postcode,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </p>
                {opportunity.latitude !== null && opportunity.longitude !== null && (
                  <div className="mt-3">
                    <VenueMap
                      latitude={opportunity.latitude}
                      longitude={opportunity.longitude}
                      label={opportunity.venueName ?? opportunity.title}
                    />
                  </div>
                )}
              </>
            )}
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-medium text-ink">Environment</dt>
                <dd className="text-ink-muted">{formatEnvironment(opportunity.environment)}</dd>
              </div>
              <div>
                <dt className="font-medium text-ink">Wheelchair access</dt>
                <dd className="text-ink-muted">
                  {opportunity.wheelchairAccessible ? 'Yes' : 'Not confirmed'}
                </dd>
              </div>
              {/* A yes/no flag rarely answers a real access question. Where the organisation
                  has written more, it is the part that actually helps. */}
              {opportunity.accessibilityInfo && (
                <div>
                  <dt className="font-medium text-ink">Accessibility</dt>
                  <dd className="text-ink-muted">{opportunity.accessibilityInfo}</dd>
                </div>
              )}
              {opportunity.parkingAvailable && (
                <div>
                  <dt className="font-medium text-ink">Parking</dt>
                  <dd className="text-ink-muted">{opportunity.parkingInfo || 'Available'}</dd>
                </div>
              )}
              {opportunity.publicTransportNearby && (
                <div>
                  <dt className="font-medium text-ink">Public transport</dt>
                  <dd className="text-ink-muted">{opportunity.publicTransportInfo || 'Nearby'}</dd>
                </div>
              )}
              {opportunity.toiletsInfo && (
                <div>
                  <dt className="font-medium text-ink">Toilets</dt>
                  <dd className="text-ink-muted">{opportunity.toiletsInfo}</dd>
                </div>
              )}
              {opportunity.refreshmentsInfo && (
                <div>
                  <dt className="font-medium text-ink">Refreshments</dt>
                  <dd className="text-ink-muted">{opportunity.refreshmentsInfo}</dd>
                </div>
              )}
              {opportunity.weatherDependent && (
                <div>
                  <dt className="font-medium text-ink">Weather</dt>
                  <dd className="text-ink-muted">This activity is weather-dependent.</dd>
                </div>
              )}
            </dl>
          </section>

          <section aria-labelledby="cost-heading">
            <h2 id="cost-heading" className="text-lg font-semibold text-ink">
              Cost
            </h2>
            <p className="mt-2 text-sm text-ink-muted">
              {formatCost(opportunity.costType, opportunity.costAmount)}
            </p>
            {opportunity.costDescription && (
              <p className="text-sm text-ink-muted">{opportunity.costDescription}</p>
            )}
            {opportunity.expensesCovered && (
              <p className="mt-1 text-sm text-ink-muted">
                {opportunity.expensesInfo || 'Reasonable expenses are covered.'}
              </p>
            )}
            <p className="mt-2 text-sm text-ink-muted">
              Group size: {formatGroupSize(opportunity.minGroupSize, opportunity.maxGroupSize)}
            </p>
          </section>

          <section aria-labelledby="contact-heading">
            <h2 id="contact-heading" className="text-lg font-semibold text-ink">
              Contact
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={() => setContactOpen(true)}>
                Message {opportunity.organisation.name}
              </Button>
              {opportunity.publicEmail && (
                <a
                  href={`mailto:${opportunity.publicEmail}`}
                  className="text-sm font-medium text-accent hover:underline"
                >
                  {opportunity.publicEmail}
                </a>
              )}
              {opportunity.publicTelephone && (
                <span className="text-sm text-ink-muted">{opportunity.publicTelephone}</span>
              )}
            </div>
          </section>

          <section aria-labelledby="reviews-heading">
            <h2 id="reviews-heading" className="text-lg font-semibold text-ink">
              Reviews
            </h2>
            <div className="mt-3">
              {reviewsQuery.isLoading && <Skeleton className="h-32" />}
              {reviewsQuery.isError && (
                <ErrorState description="We couldn't load reviews." onRetry={() => reviewsQuery.refetch()} />
              )}
              {reviewsQuery.data && (
                <ReviewsSummary rating={reviewsQuery.data.rating} reviews={reviewsQuery.data.reviews.items} />
              )}
            </div>
          </section>
        </div>

        <aside>
          <div className="lg:sticky lg:top-6">
            <BookingPanel
              opportunityId={opportunity.id}
              slots={opportunity.upcomingSlots}
              minGroupSize={opportunity.minGroupSize}
              maxGroupSize={opportunity.maxGroupSize}
              minNoticeDays={opportunity.minNoticeDays}
            />
          </div>
        </aside>
      </div>

      <ContactOrganisationModal
        opportunityId={opportunity.id}
        organisationName={opportunity.organisation.name}
        open={contactOpen}
        onClose={() => setContactOpen(false)}
      />
    </Container>
  );
}
