import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { favouritesApi } from '../../api/favourites';
import { referenceApi } from '../../api/reference';
import { searchApi, type OpportunitySearchResponse, type OpportunitySearchSort } from '../../api/search';
import { OpportunityFilterPanel } from '../../components/opportunities/OpportunityFilterPanel';
import { OpportunityResultCard } from '../../components/opportunities/OpportunityResultCard';
import { OpportunitySearchMap } from '../../components/opportunities/OpportunitySearchMap';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Container } from '../../components/layout/Container';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import {
  DEFAULT_PAGE_SIZE,
  filtersToSearchParams,
  parseFilters,
  toSearchApiParams,
  type SearchFilters,
  type ViewMode,
} from './opportunitySearchParams';

const VIEW_OPTIONS: { value: ViewMode; label: string; testId: string }[] = [
  { value: 'list', label: 'List', testId: 'view-list' },
  { value: 'map', label: 'Map', testId: 'view-map' },
  { value: 'split', label: 'Split', testId: 'view-split' },
];

function ResultsSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-56" />
      ))}
    </div>
  );
}

export default function OpportunitiesSearch() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [filtersModalOpen, setFiltersModalOpen] = useState(false);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'list' | 'map'>('list');

  const apiParams = useMemo(
    () => ({
      ...toSearchApiParams(filters),
      page: (filters.page ?? 1) - 1,
      pageSize: DEFAULT_PAGE_SIZE,
    }),
    [filters],
  );

  const referenceQuery = useQuery({ queryKey: ['reference', 'all'], queryFn: referenceApi.all });

  const searchQuery = useQuery({
    queryKey: ['opportunities', 'search', apiParams],
    queryFn: () => searchApi.search(apiParams),
  });

  const mapQuery = useQuery({
    queryKey: ['opportunities', 'map', apiParams],
    queryFn: () => searchApi.map({ ...apiParams, limit: 300 }),
    enabled: filters.view !== 'list',
  });

  function applyFilters(next: SearchFilters) {
    setSearchParams(filtersToSearchParams(next));
    setFiltersModalOpen(false);
  }

  function setView(view: ViewMode) {
    setSearchParams(filtersToSearchParams({ ...filters, view }));
  }

  function setSort(sort: OpportunitySearchSort) {
    setSearchParams(filtersToSearchParams({ ...filters, sort, page: 1 }));
  }

  function setPage(page: number) {
    setSearchParams(filtersToSearchParams({ ...filters, page }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setBbox(bbox: string) {
    setSearchParams(filtersToSearchParams({ ...filters, bbox, page: 1 }));
  }

  function updateCachedFavourite(opportunityId: string, favourited: boolean) {
    queryClient.setQueriesData<OpportunitySearchResponse>(
      { predicate: (query) => query.queryKey[0] === 'opportunities' && query.queryKey[1] === 'search' },
      (old) =>
        old && {
          ...old,
          results: {
            ...old.results,
            items: old.results.items.map((item) =>
              item.id === opportunityId ? { ...item, favourited } : item,
            ),
          },
        },
    );
  }

  async function toggleFavourite(opportunityId: string, nextFavourited: boolean) {
    if (!user) {
      const next = encodeURIComponent(`${location.pathname}${location.search}`);
      navigate(`/signin?next=${next}`);
      return;
    }
    updateCachedFavourite(opportunityId, nextFavourited);
    try {
      if (nextFavourited) {
        await favouritesApi.addOpportunity(opportunityId);
      } else {
        await favouritesApi.removeOpportunity(opportunityId);
      }
    } catch {
      updateCachedFavourite(opportunityId, !nextFavourited);
      showToast({ title: 'Could not update your favourites', variant: 'error' });
    }
  }

  const results = searchQuery.data?.results;
  const currentPage = results ? results.page + 1 : (filters.page ?? 1);

  function renderList() {
    if (searchQuery.isLoading) return <ResultsSkeleton />;

    if (searchQuery.isError) {
      return (
        <ErrorState description="We couldn't load opportunities." onRetry={() => searchQuery.refetch()} />
      );
    }

    if (!results || results.items.length === 0) {
      return (
        <div data-testid="search-empty">
          <EmptyState
            title="No opportunities match your search"
            description="Try widening your radius, clearing a filter, or choosing a different date range."
            action={
              <Button
                variant="secondary"
                onClick={() => setSearchParams(filtersToSearchParams({ view: filters.view }))}
              >
                Clear filters
              </Button>
            }
          />
        </div>
      );
    }

    return (
      <>
        <div role="list" data-testid="search-results" className="grid gap-4 sm:grid-cols-2">
          {results.items.map((opportunity) => (
            <OpportunityResultCard
              key={opportunity.id}
              opportunity={opportunity}
              onToggleFavourite={toggleFavourite}
              highlighted={selectedPinId === opportunity.id || hoveredCardId === opportunity.id}
              onMouseEnter={() => setHoveredCardId(opportunity.id)}
              onMouseLeave={() => setHoveredCardId(null)}
            />
          ))}
        </div>
        <Pagination
          page={currentPage}
          totalPages={results.totalPages}
          onPageChange={setPage}
          className="mt-6"
        />
      </>
    );
  }

  function renderMap(heightClass: string) {
    if (mapQuery.isError) {
      return <ErrorState description="We couldn't load the map." onRetry={() => mapQuery.refetch()} />;
    }

    const pins = mapQuery.data ?? [];

    return (
      <div>
        <OpportunitySearchMap
          pins={pins}
          selectedId={selectedPinId}
          onSelect={setSelectedPinId}
          onSearchThisArea={setBbox}
          className={heightClass}
        />
        {/* Accessible, non-visual equivalent of the map's pins, for screen reader and keyboard users. */}
        <div className="sr-only">
          <h2>Opportunities shown on the map</h2>
          <ul>
            {pins.map((pin) => (
              <li key={pin.id}>
                <a href={`/opportunities/${pin.id}`}>{pin.title}</a> &mdash; {pin.organisationName}
                {pin.nextDate && <> &mdash; next date {pin.nextDate}</>}
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  return (
    <Container className="py-8">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Volunteering opportunities</h1>
          {searchQuery.data?.resolvedLocation && (
            <p className="mt-1 text-sm text-ink-muted">
              Showing results near{' '}
              <span className="font-medium text-ink">{searchQuery.data.resolvedLocation.name}</span>.
            </p>
          )}
        </div>
        <Button variant="secondary" className="lg:hidden" onClick={() => setFiltersModalOpen(true)}>
          Filters
        </Button>
      </div>

      {searchQuery.data?.locationUnresolved && (
        <Alert variant="warning" className="mb-6">
          We couldn&apos;t find &ldquo;{filters.location}&rdquo;, so results below aren&apos;t filtered by
          distance.
        </Alert>
      )}

      <div className="grid gap-8 lg:grid-cols-[18rem_1fr]">
        <aside className="hidden lg:block">
          <OpportunityFilterPanel
            filters={filters}
            referenceData={referenceQuery.data}
            onSubmit={applyFilters}
          />
        </aside>

        <Modal
          open={filtersModalOpen}
          onClose={() => setFiltersModalOpen(false)}
          title="Filter opportunities"
        >
          <OpportunityFilterPanel
            filters={filters}
            referenceData={referenceQuery.data}
            onSubmit={applyFilters}
          />
        </Modal>

        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-muted">
              {results
                ? `${results.totalItems} opportunit${results.totalItems === 1 ? 'y' : 'ies'} found`
                : ' '}
            </p>

            <div className="flex items-center gap-3">
              <label htmlFor="opportunities-sort" className="text-sm text-ink-muted">
                Sort by
              </label>
              <Select
                id="opportunities-sort"
                value={filters.sort ?? (filters.q ? 'RELEVANCE' : 'SOONEST')}
                onChange={(event) => setSort(event.target.value as OpportunitySearchSort)}
                className="w-auto"
              >
                {/* Only meaningful with a text query — the backend falls back to Soonest
                    without one, but offering it unconditionally would be misleading. */}
                {filters.q ? <option value="RELEVANCE">Best match</option> : null}
                <option value="SOONEST">Soonest</option>
                <option value="DISTANCE">Distance</option>
                <option value="NEWEST">Newest</option>
                <option value="RATING">Rating</option>
              </Select>

              <div
                role="group"
                aria-label="Choose a view"
                className="flex rounded-lg border border-border p-0.5"
              >
                {VIEW_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    data-testid={option.testId}
                    aria-pressed={filters.view === option.value}
                    onClick={() => setView(option.value)}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                      filters.view === option.value
                        ? 'bg-accent text-white'
                        : 'text-ink-muted hover:bg-surface'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filters.view === 'list' && renderList()}

          {filters.view === 'map' && (
            <>
              {renderMap('h-[65vh] min-h-[24rem]')}
              <div className="mt-4">
                <Pagination page={currentPage} totalPages={results?.totalPages ?? 0} onPageChange={setPage} />
              </div>
            </>
          )}

          {filters.view === 'split' && (
            <>
              <div className="mb-4 flex gap-2 lg:hidden">
                <Button
                  size="sm"
                  variant={mobilePane === 'list' ? 'primary' : 'secondary'}
                  onClick={() => setMobilePane('list')}
                >
                  List
                </Button>
                <Button
                  size="sm"
                  variant={mobilePane === 'map' ? 'primary' : 'secondary'}
                  onClick={() => setMobilePane('map')}
                >
                  Map
                </Button>
              </div>
              {/*
                One list and one map, never two. Rendering a separate mobile copy would put
                a duplicate set of results in the DOM — and a second ARIA list for screen
                readers. The panes are placed side by side from lg upwards, and below that
                the toggle above decides which one is shown.
              */}
              <div className="gap-6 lg:grid lg:grid-cols-2">
                <div className={mobilePane === 'list' ? 'block' : 'hidden lg:block'}>{renderList()}</div>
                <div className={mobilePane === 'map' ? 'block' : 'hidden lg:block'}>
                  {renderMap('h-[60vh] min-h-[20rem] lg:h-[calc(100vh-14rem)] lg:min-h-[30rem]')}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </Container>
  );
}
