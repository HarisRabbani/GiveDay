import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OpportunityFilterPanel } from './OpportunityFilterPanel';
import type { SearchFilters } from '../../pages/public/opportunitySearchParams';

const baseFilters: SearchFilters = { view: 'list', page: 1, pageSize: 12, sort: 'SOONEST' };

const referenceData = {
  activityTypes: [{ id: 'a1', code: 'GARDENING', label: 'Gardening', description: null }],
  causeTypes: [{ id: 'c1', code: 'ENVIRONMENT', label: 'Environment', description: null }],
  physicalLevels: [{ code: 'LIGHT', label: 'Light', description: null }],
  reportReasons: [],
};

describe('OpportunityFilterPanel', () => {
  it('submits the entered location, date and group size, resetting the page to 1', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(
      <OpportunityFilterPanel
        filters={{ ...baseFilters, page: 3 }}
        referenceData={referenceData}
        onSubmit={onSubmit}
      />,
    );

    await user.type(screen.getByTestId('search-location'), 'Manchester');
    fireEvent.change(screen.getByTestId('search-date-from'), { target: { value: '2026-10-01' } });
    await user.click(screen.getByRole('button', { name: 'Increase Group size' }));
    await user.click(screen.getByTestId('search-submit'));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ location: 'Manchester', dateFrom: '2026-10-01', groupSize: 2, page: 1 }),
    );
  });

  it('toggles the "does not require a DBS check" filter on and off', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(
      <OpportunityFilterPanel filters={baseFilters} referenceData={referenceData} onSubmit={onSubmit} />,
    );

    await user.click(screen.getByRole('switch', { name: 'Does not require a DBS check' }));
    await user.click(screen.getByTestId('search-submit'));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ dbsRequired: false }));

    await user.click(screen.getByRole('switch', { name: 'Does not require a DBS check' }));
    await user.click(screen.getByTestId('search-submit'));
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ dbsRequired: undefined }));
  });

  it('lists activity types and causes from reference data as filter options', () => {
    const onSubmit = vi.fn();
    render(
      <OpportunityFilterPanel filters={baseFilters} referenceData={referenceData} onSubmit={onSubmit} />,
    );

    expect(screen.getByRole('checkbox', { name: 'Gardening' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Environment' })).toBeInTheDocument();
  });

  it('resets the draft when the filters prop changes externally (e.g. browser back)', () => {
    const onSubmit = vi.fn();
    const { rerender } = render(
      <OpportunityFilterPanel
        filters={{ ...baseFilters, location: 'Leeds' }}
        referenceData={referenceData}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByTestId('search-location')).toHaveValue('Leeds');

    rerender(
      <OpportunityFilterPanel
        filters={{ ...baseFilters, location: 'York' }}
        referenceData={referenceData}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByTestId('search-location')).toHaveValue('York');
  });
});
