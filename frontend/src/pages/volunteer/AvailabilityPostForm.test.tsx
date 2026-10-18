import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AvailabilityPostForm } from './AvailabilityPostForm';

vi.mock('../../api/reference', () => ({
  referenceApi: {
    all: vi.fn().mockResolvedValue({
      activityTypes: [{ id: 'activity-1', code: 'GARDENING', label: 'Gardening', description: null }],
      causeTypes: [{ id: 'cause-1', code: 'ENVIRONMENT', label: 'Environment', description: null }],
      physicalLevels: [],
      reportReasons: [],
    }),
  },
}));

function renderForm(onSubmit = vi.fn().mockResolvedValue(undefined)) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AvailabilityPostForm submitLabel="Save draft" onSubmit={onSubmit} />
    </QueryClientProvider>,
  );
  return { onSubmit };
}

describe('AvailabilityPostForm', () => {
  it('shows validation errors instead of submitting when required fields are missing', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    expect(await screen.findByLabelText('Location')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(await screen.findByText('Enter a location')).toBeInTheDocument();
    expect(screen.getByText('Choose a start date')).toBeInTheDocument();
    expect(screen.getByText('Choose an end date')).toBeInTheDocument();
    expect(screen.getByText('Choose at least one day of the week')).toBeInTheDocument();
    expect(screen.getByText('Choose an expiry date')).toBeInTheDocument();
    expect(screen.getByText('Choose at least one activity type')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits the mapped request once the required fields are filled in', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await screen.findByLabelText('Location');

    await user.type(screen.getByLabelText('Location'), 'Manchester');
    await user.type(screen.getByLabelText('Available from'), '2026-10-01');
    await user.type(screen.getByLabelText('Available to'), '2026-11-01');
    await user.type(screen.getByLabelText('Expires on'), '2026-10-20');
    await user.click(screen.getByText('Mon'));
    await user.click(screen.getByText('Gardening'));

    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        postType: 'INDIVIDUAL',
        locationLabel: 'Manchester',
        availableFrom: '2026-10-01',
        availableTo: '2026-11-01',
        expiresAt: '2026-10-20',
        weekdays: [1],
        activityTypeIds: ['activity-1'],
      }),
    );
  });
});
