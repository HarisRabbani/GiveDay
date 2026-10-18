import { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { favouritesApi } from '../../api/favourites';
import { mediaApi } from '../../api/media';
import { organisationsApi } from '../../api/organisations';
import { reviewsApi } from '../../api/reviews';
import { searchApi } from '../../api/search';
import { OpportunityResultCard } from '../../components/opportunities/OpportunityResultCard';
import { ReviewsSummary } from '../../components/reviews/ReviewsSummary';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Container } from '../../components/layout/Container';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { StarRating } from '../../components/ui/StarRating';
import { Tabs } from '../../components/ui/Tabs';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../lib/auth';

const ORGANISATION_TYPE_LABELS: Record<string, string> = {
  CHARITY: 'Registered charity',
  COMMUNITY_GROUP: 'Community group',
  SOCIAL_ENTERPRISE: 'Social enterprise',
  CIC: 'Community interest company',
  PUBLIC_SECTOR: 'Public sector',
  OTHER: 'Organisation',
};

function ProfileSkeleton() {
  return (
    <Container className="py-10">
      <Skeleton className="h-24 w-24 rounded-full" />
      <Skeleton className="mt-4 h-8 w-1/2" />
      <Skeleton className="mt-6 h-40" />
    </Container>
  );
}

export default function OrganisationProfile() {
  const { slug = '' } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState('about');

  const orgQuery = useQuery({
    queryKey: ['organisation', 'slug', slug],
    queryFn: () => organisationsApi.getPublicBySlug(slug),
    enabled: Boolean(slug),
  });

  const organisation = orgQuery.data;

  const reviewsQuery = useQuery({
    queryKey: ['organisation', organisation?.id, 'reviews'],
    queryFn: () => reviewsApi.forOrganisation(organisation!.id),
    enabled: Boolean(organisation),
  });

  // There is no public "opportunities for this organisation" endpoint (the equivalent
  // backend route requires organisation membership), so we pull a page of the public
  // search results and filter by organisation id client-side. Fine for a profile page;
  // an organisation with more than 100 live opportunities would need a dedicated endpoint.
  const opportunitiesQuery = useQuery({
    queryKey: ['organisation', organisation?.id, 'opportunities'],
    queryFn: () => searchApi.search({ pageSize: 100, sort: 'SOONEST' }),
    enabled: Boolean(organisation),
  });

  const orgOpportunities = useMemo(
    () =>
      opportunitiesQuery.data?.results.items.filter((item) => item.organisation.id === organisation?.id) ??
      [],
    [opportunitiesQuery.data, organisation],
  );

  const favouriteMutation = useMutation({
    mutationFn: (nextFavourited: boolean) =>
      nextFavourited
        ? favouritesApi.addOrganisation(organisation!.id)
        : favouritesApi.removeOrganisation(organisation!.id),
    onError: () => showToast({ title: 'Could not update your favourites', variant: 'error' }),
  });

  const [favourited, setFavourited] = useState(false);

  function toggleFavourite() {
    if (!organisation) return;
    if (!user) {
      const next = encodeURIComponent(`${location.pathname}${location.search}`);
      navigate(`/signin?next=${next}`);
      return;
    }
    const nextFavourited = !favourited;
    setFavourited(nextFavourited);
    favouriteMutation.mutate(nextFavourited, {
      onError: () => setFavourited(!nextFavourited),
    });
  }

  if (orgQuery.isLoading) return <ProfileSkeleton />;

  if (orgQuery.isError || !organisation) {
    return (
      <Container className="py-16">
        <ErrorState
          title="We couldn't load this organisation"
          description="It may not exist, or there was a problem reaching the server."
          onRetry={() => orgQuery.refetch()}
        />
      </Container>
    );
  }

  const address = [organisation.city, organisation.postcode].filter(Boolean).join(', ');

  return (
    <Container className="py-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-4">
          <Avatar
            name={organisation.name}
            src={organisation.logoMediaId ? mediaApi.fileUrl(organisation.logoMediaId) : undefined}
            size="lg"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-ink">{organisation.name}</h1>
              {/* Only verified organisations are ever served by the public profile endpoint. */}
              <Badge tone="accent">Verified</Badge>
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              {ORGANISATION_TYPE_LABELS[organisation.organisationType] ?? organisation.organisationType}
              {address && ` · ${address}`}
            </p>
            {organisation.ratingAverage !== null && (
              <div className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
                <StarRating value={Math.round(organisation.ratingAverage)} label="Average rating" />
                <span>
                  {organisation.ratingAverage.toFixed(1)} ({organisation.ratingCount})
                </span>
              </div>
            )}
          </div>
        </div>
        <Button variant={favourited ? 'primary' : 'secondary'} onClick={toggleFavourite}>
          {favourited ? 'Following' : 'Follow'}
        </Button>
      </div>

      <div className="mt-6 flex flex-wrap gap-4 text-sm">
        {organisation.website && (
          <a
            href={organisation.website}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-accent hover:underline"
          >
            Visit website
          </a>
        )}
        {organisation.publicEmail && (
          <a href={`mailto:${organisation.publicEmail}`} className="font-medium text-accent hover:underline">
            {organisation.publicEmail}
          </a>
        )}
        {organisation.publicTelephone && (
          <span className="text-ink-muted">{organisation.publicTelephone}</span>
        )}
      </div>

      <Tabs
        className="mt-8"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          {
            value: 'about',
            label: 'About',
            panel: organisation.description ? (
              <p className="whitespace-pre-line text-sm text-ink-muted">{organisation.description}</p>
            ) : (
              <p className="text-sm text-ink-muted">This organisation hasn&apos;t added a description yet.</p>
            ),
          },
          {
            value: 'opportunities',
            label: `Opportunities (${orgOpportunities.length})`,
            panel: opportunitiesQuery.isLoading ? (
              <Skeleton className="h-40" />
            ) : orgOpportunities.length === 0 ? (
              <EmptyState
                title="No open opportunities right now"
                description="Check back soon, or follow this organisation to be notified."
              />
            ) : (
              <div role="list" className="grid gap-4 sm:grid-cols-2">
                {orgOpportunities.map((opportunity) => (
                  <OpportunityResultCard key={opportunity.id} opportunity={opportunity} />
                ))}
              </div>
            ),
          },
          {
            value: 'reviews',
            label: 'Reviews',
            panel: reviewsQuery.isLoading ? (
              <Skeleton className="h-32" />
            ) : reviewsQuery.isError ? (
              <ErrorState description="We couldn't load reviews." onRetry={() => reviewsQuery.refetch()} />
            ) : reviewsQuery.data ? (
              <ReviewsSummary rating={reviewsQuery.data.rating} reviews={reviewsQuery.data.reviews.items} />
            ) : null,
          },
        ]}
      />
    </Container>
  );
}
