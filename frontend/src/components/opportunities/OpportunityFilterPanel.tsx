import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { ReferenceData } from '../../api/reference';
import type { CostFilter, EnvironmentType, TimeOfDay } from '../../api/types';
import { Button } from '../ui/Button';
import { DateInput } from '../ui/DateInput';
import { FormField } from '../ui/FormField';
import { Input } from '../ui/Input';
import { MultiSelect } from '../ui/MultiSelect';
import { NumberStepper } from '../ui/NumberStepper';
import { RangeSlider } from '../ui/RangeSlider';
import { Switch } from '../ui/Switch';
import type { SearchFilters } from '../../pages/public/opportunitySearchParams';

export interface OpportunityFilterPanelProps {
  filters: SearchFilters;
  referenceData?: ReferenceData;
  onSubmit: (filters: SearchFilters) => void;
}

const TIME_OF_DAY_OPTIONS: { value: TimeOfDay; label: string }[] = [
  { value: 'MORNING', label: 'Morning' },
  { value: 'AFTERNOON', label: 'Afternoon' },
  { value: 'EVENING', label: 'Evening' },
  { value: 'FULL_DAY', label: 'Full day' },
];

const COST_OPTIONS: { value: CostFilter; label: string }[] = [
  { value: 'FREE', label: 'Free' },
  { value: 'OPTIONAL_DONATION', label: 'Optional donation' },
  { value: 'PAID', label: 'Paid' },
];

const ENVIRONMENT_OPTIONS: { value: EnvironmentType; label: string }[] = [
  { value: 'INDOOR', label: 'Indoor' },
  { value: 'OUTDOOR', label: 'Outdoor' },
  { value: 'MIXED', label: 'Indoor and outdoor' },
  { value: 'REMOTE', label: 'Remote' },
];

/**
 * The full opportunity search filter form. Holds a local draft so typing doesn't push a
 * URL update (and a new search) on every keystroke; changes only take effect on submit,
 * which is also what keeps the browser back button meaningful.
 */
export function OpportunityFilterPanel({ filters, referenceData, onSubmit }: OpportunityFilterPanelProps) {
  const [draft, setDraft] = useState<SearchFilters>(filters);

  // Keep the draft in sync when the URL changes from outside this form (back/forward, a
  // "clear filters" link elsewhere, etc).
  useEffect(() => {
    setDraft(filters);
  }, [filters]);

  function update<K extends keyof SearchFilters>(key: K, value: SearchFilters[K] | undefined) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit({ ...draft, page: 1 });
  }

  return (
    <form aria-label="Filter opportunities" onSubmit={handleSubmit} className="space-y-6">
      <FormField label="Location" htmlFor="search-location">
        <Input
          id="search-location"
          data-testid="search-location"
          type="text"
          placeholder="Town, city or postcode"
          value={draft.location ?? ''}
          onChange={(event) => update('location', event.target.value || undefined)}
        />
      </FormField>

      <RangeSlider
        label="Search radius"
        value={draft.radiusKm ?? 25}
        onChange={(value) => update('radiusKm', value)}
        min={1}
        max={100}
        formatValue={(value) => `${value} km`}
      />

      <div className="grid grid-cols-2 gap-3">
        <FormField label="From" htmlFor="search-date-from">
          <DateInput
            id="search-date-from"
            data-testid="search-date-from"
            value={draft.dateFrom ?? ''}
            onChange={(event) => update('dateFrom', event.target.value || undefined)}
          />
        </FormField>
        <FormField label="To" htmlFor="search-date-to">
          <DateInput
            id="search-date-to"
            data-testid="search-date-to"
            value={draft.dateTo ?? ''}
            onChange={(event) => update('dateTo', event.target.value || undefined)}
          />
        </FormField>
      </div>

      <MultiSelect
        legend="Time of day"
        variant="chips"
        options={TIME_OF_DAY_OPTIONS}
        values={draft.timeOfDay ?? []}
        onChange={(values) => update('timeOfDay', values.length ? (values as TimeOfDay[]) : undefined)}
      />

      <div>
        <NumberStepper
          testId="search-group-size"
          label="Group size"
          value={draft.groupSize ?? 1}
          onChange={(value) => update('groupSize', value > 1 ? value : undefined)}
          min={1}
          max={100}
        />
      </div>

      {referenceData && referenceData.activityTypes.length > 0 && (
        <MultiSelect
          legend="Activity type"
          options={referenceData.activityTypes.map((activity) => ({
            value: activity.id,
            label: activity.label,
          }))}
          values={draft.activityTypeIds ?? []}
          onChange={(values) => update('activityTypeIds', values.length ? values : undefined)}
        />
      )}

      {referenceData && referenceData.causeTypes.length > 0 && (
        <MultiSelect
          legend="Cause"
          options={referenceData.causeTypes.map((cause) => ({ value: cause.id, label: cause.label }))}
          values={draft.causeTypeIds ?? []}
          onChange={(values) => update('causeTypeIds', values.length ? values : undefined)}
        />
      )}

      <MultiSelect
        legend="Cost"
        variant="chips"
        options={COST_OPTIONS}
        values={draft.cost ?? []}
        onChange={(values) => update('cost', values.length ? (values as CostFilter[]) : undefined)}
      />

      <div className="grid grid-cols-2 gap-3">
        <NumberStepper
          label="Min duration (min)"
          value={draft.minDurationMinutes ?? 0}
          onChange={(value) => update('minDurationMinutes', value > 0 ? value : undefined)}
          min={0}
          max={720}
          step={30}
        />
        <NumberStepper
          label="Max duration (min)"
          value={draft.maxDurationMinutes ?? 720}
          onChange={(value) => update('maxDurationMinutes', value < 720 ? value : undefined)}
          min={0}
          max={720}
          step={30}
        />
      </div>

      <MultiSelect
        legend="Environment"
        variant="chips"
        options={ENVIRONMENT_OPTIONS}
        values={draft.environment ?? []}
        onChange={(values) =>
          update('environment', values.length ? (values as EnvironmentType[]) : undefined)
        }
      />

      {referenceData && referenceData.physicalLevels.length > 0 && (
        <MultiSelect
          legend="Physical level"
          options={referenceData.physicalLevels.map((level) => ({ value: level.code, label: level.label }))}
          values={draft.physicalLevel ?? []}
          onChange={(values) => update('physicalLevel', values.length ? values : undefined)}
        />
      )}

      <div className="space-y-3 border-t border-border pt-4">
        <Switch
          label="Corporate-friendly"
          checked={draft.corporateFriendly ?? false}
          onChange={(checked) => update('corporateFriendly', checked || undefined)}
        />
        <Switch
          label="Wheelchair accessible"
          checked={draft.wheelchairAccessible ?? false}
          onChange={(checked) => update('wheelchairAccessible', checked || undefined)}
        />
        <Switch
          label="Does not require a DBS check"
          checked={draft.dbsRequired === false}
          onChange={(checked) => update('dbsRequired', checked ? false : undefined)}
        />
        <Switch
          label="Only show opportunities with spaces"
          checked={draft.hasSpaces ?? false}
          onChange={(checked) => update('hasSpaces', checked || undefined)}
        />
        <Switch
          label="Parking available"
          checked={draft.parking ?? false}
          onChange={(checked) => update('parking', checked || undefined)}
        />
        <Switch
          label="Near public transport"
          checked={draft.publicTransport ?? false}
          onChange={(checked) => update('publicTransport', checked || undefined)}
        />
      </div>

      <Button type="submit" data-testid="search-submit" size="lg" className="w-full">
        Search
      </Button>
    </form>
  );
}
