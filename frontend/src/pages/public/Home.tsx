import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { referenceApi } from '../../api/reference';
import { toQuery } from '../../api/queryString';
import { searchApi, type OpportunityCardResponse } from '../../api/search';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Container } from '../../components/layout/Container';
import { DateInput } from '../../components/ui/DateInput';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { NumberStepper } from '../../components/ui/NumberStepper';
import { Skeleton } from '../../components/ui/Skeleton';

const HOW_IT_WORKS = [
  {
    title: 'Search',
    description: 'Filter by location, date, group size and cause to find opportunities that fit.',
  },
  {
    title: 'Request a place',
    description: 'Ask to join a date directly — as an individual, a family or a workplace team.',
  },
  {
    title: 'Turn up and make an impact',
    description: 'The organisation confirms your place, and your hours are recorded automatically.',
  },
];

function OpportunityCard({ opportunity }: { opportunity: OpportunityCardResponse }) {
  return (
    <Card className="flex h-full flex-col gap-3" role="listitem">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-base font-semibold text-ink">
          <Link to={`/opportunities/${opportunity.id}`} className="hover:underline">
            {opportunity.title}
          </Link>
        </h3>
        {opportunity.costType === 'FREE' && <Badge tone="success">Free</Badge>}
      </div>
      <p className="line-clamp-2 text-sm text-ink-muted">{opportunity.summary}</p>
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-subtle">
        <span>{opportunity.organisation.name}</span>
        {opportunity.remote ? <span>Remote</span> : opportunity.city && <span>{opportunity.city}</span>}
        {opportunity.nextSlot && <span>Next date {opportunity.nextSlot.date}</span>}
      </div>
    </Card>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [location, setLocation] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [groupSize, setGroupSize] = useState(1);

  const referenceQuery = useQuery({ queryKey: ['reference', 'all'], queryFn: referenceApi.all });
  const featuredQuery = useQuery({
    queryKey: ['opportunities', 'featured'],
    queryFn: () => searchApi.featured(6),
  });

  function handleSearch(event: FormEvent) {
    event.preventDefault();
    const query = toQuery({
      location: location || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      groupSize: groupSize > 1 ? groupSize : undefined,
    });
    navigate(query ? `/opportunities?${query}` : '/opportunities');
  }

  function searchByCause(causeTypeId: string) {
    navigate(`/opportunities?${toQuery({ causeTypeIds: [causeTypeId] })}`);
  }

  function searchByActivity(activityTypeId: string) {
    navigate(`/opportunities?${toQuery({ activityTypeIds: [activityTypeId] })}`);
  }

  return (
    <>
      <section className="border-b border-border bg-surface">
        <Container className="py-16 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              Find a way to give your time
            </h1>
            <p className="mt-4 text-lg text-ink-muted">
              Browse volunteering opportunities from charities and community groups near you, and book a place
              in minutes.
            </p>
          </div>

          <form
            onSubmit={handleSearch}
            className="mx-auto mt-10 max-w-3xl rounded-xl border border-border bg-white p-4 shadow-card sm:p-6"
            aria-label="Search opportunities"
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <FormField label="Location" htmlFor="home-search-location">
                <Input
                  id="home-search-location"
                  type="text"
                  placeholder="Town, city or postcode"
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                />
              </FormField>
              <FormField label="From" htmlFor="home-search-date-from">
                <DateInput
                  id="home-search-date-from"
                  value={dateFrom}
                  onChange={(event) => setDateFrom(event.target.value)}
                />
              </FormField>
              <FormField label="To" htmlFor="home-search-date-to">
                <DateInput
                  id="home-search-date-to"
                  value={dateTo}
                  onChange={(event) => setDateTo(event.target.value)}
                />
              </FormField>
              <div className="flex flex-col justify-end">
                <NumberStepper
                  label="Group size"
                  value={groupSize}
                  onChange={setGroupSize}
                  min={1}
                  max={50}
                />
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <Button type="submit" size="lg" className="flex-1">
                Find opportunities
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                className="flex-1"
                onClick={() => navigate('/register')}
              >
                Offer your time
              </Button>
            </div>

            {referenceQuery.data && referenceQuery.data.causeTypes.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
                <span className="text-xs font-medium text-ink-subtle">Popular causes:</span>
                {referenceQuery.data.causeTypes.slice(0, 6).map((cause) => (
                  <button
                    key={cause.id}
                    type="button"
                    onClick={() => searchByCause(cause.id)}
                    className="rounded-full border border-border px-3 py-1 text-xs font-medium text-ink-muted hover:border-accent hover:text-accent"
                  >
                    {cause.label}
                  </button>
                ))}
              </div>
            )}
            {referenceQuery.data && referenceQuery.data.activityTypes.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-ink-subtle">Popular activities:</span>
                {referenceQuery.data.activityTypes.slice(0, 6).map((activity) => (
                  <button
                    key={activity.id}
                    type="button"
                    onClick={() => searchByActivity(activity.id)}
                    className="rounded-full border border-border px-3 py-1 text-xs font-medium text-ink-muted hover:border-accent hover:text-accent"
                  >
                    {activity.label}
                  </button>
                ))}
              </div>
            )}
          </form>
        </Container>
      </section>

      <section aria-labelledby="featured-heading">
        <Container className="py-14">
          <div className="mb-6 flex items-end justify-between">
            <h2 id="featured-heading" className="text-xl font-semibold text-ink">
              Opportunities starting soon
            </h2>
            <Link to="/opportunities" className="text-sm font-medium text-accent hover:underline">
              See all opportunities
            </Link>
          </div>

          {featuredQuery.isLoading && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }, (_, i) => (
                <Skeleton key={i} className="h-40" />
              ))}
            </div>
          )}

          {featuredQuery.isError && (
            <ErrorState
              description="We couldn't load featured opportunities."
              onRetry={() => featuredQuery.refetch()}
            />
          )}

          {featuredQuery.data && featuredQuery.data.length === 0 && (
            <EmptyState
              title="No featured opportunities yet"
              description="New opportunities are added all the time — search to see everything currently open."
              action={
                <Button variant="secondary" onClick={() => navigate('/opportunities')}>
                  Browse opportunities
                </Button>
              }
            />
          )}

          {featuredQuery.data && featuredQuery.data.length > 0 && (
            <div role="list" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {featuredQuery.data.map((opportunity) => (
                <OpportunityCard key={opportunity.id} opportunity={opportunity} />
              ))}
            </div>
          )}
        </Container>
      </section>

      <section className="border-t border-border bg-surface" aria-labelledby="how-it-works-heading">
        <Container className="py-14">
          <h2 id="how-it-works-heading" className="text-xl font-semibold text-ink">
            How it works
          </h2>
          <ol className="mt-8 grid gap-8 sm:grid-cols-3">
            {HOW_IT_WORKS.map((step, index) => (
              <li key={step.title} className="flex flex-col gap-2">
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-sm font-semibold text-white"
                >
                  {index + 1}
                </span>
                <h3 className="text-base font-semibold text-ink">{step.title}</h3>
                <p className="text-sm text-ink-muted">{step.description}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      <section aria-labelledby="charities-heading">
        <Container className="flex flex-col items-start gap-4 py-14 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="charities-heading" className="text-xl font-semibold text-ink">
              Running a charity or community group?
            </h2>
            <p className="mt-2 max-w-xl text-sm text-ink-muted">
              List your volunteering opportunities on GiveDay, manage bookings and build a team of regular
              volunteers — free to get started.
            </p>
          </div>
          <Button
            size="lg"
            onClick={() =>
              // Signed in, go straight to the form; otherwise sign in or register first
              // and come back to it.
              navigate(user ? '/org/new' : '/signin?next=%2Forg%2Fnew')
            }
          >
            Register your organisation
          </Button>
        </Container>
      </section>
    </>
  );
}
