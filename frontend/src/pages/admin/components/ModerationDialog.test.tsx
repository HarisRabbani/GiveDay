import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ModerationDialog } from './ModerationDialog';

describe('ModerationDialog', () => {
  it.each(['reject', 'request-changes', 'suspend', 'remove'] as const)(
    'requires a reason for %s and does not confirm without one',
    async (action) => {
      const user = userEvent.setup();
      const onConfirm = vi.fn().mockResolvedValue(undefined);

      render(
        <ModerationDialog action={action} itemLabel="this item" onClose={vi.fn()} onConfirm={onConfirm} />,
      );

      await user.click(screen.getByTestId('confirm-moderation'));

      expect(await screen.findByText('Give a reason for this decision')).toBeInTheDocument();
      expect(onConfirm).not.toHaveBeenCalled();
    },
  );

  it.each(['reject', 'request-changes', 'suspend', 'remove'] as const)(
    'confirms %s once a reason is given',
    async (action) => {
      const user = userEvent.setup();
      const onConfirm = vi.fn().mockResolvedValue(undefined);

      render(
        <ModerationDialog action={action} itemLabel="this item" onClose={vi.fn()} onConfirm={onConfirm} />,
      );

      await user.type(screen.getByTestId('moderation-reason'), 'Does not meet the guidelines');
      await user.click(screen.getByTestId('confirm-moderation'));

      await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('Does not meet the guidelines'));
    },
  );

  it.each(['approve', 'restore', 'archive', 'reactivate'] as const)(
    'confirms %s without requiring a reason',
    async (action) => {
      const user = userEvent.setup();
      const onConfirm = vi.fn().mockResolvedValue(undefined);

      render(
        <ModerationDialog action={action} itemLabel="this item" onClose={vi.fn()} onConfirm={onConfirm} />,
      );

      await user.click(screen.getByTestId('confirm-moderation'));

      await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(undefined));
    },
  );

  it('passes an optional reason through when one is given for a non-required action', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue(undefined);

    render(
      <ModerationDialog action="approve" itemLabel="this item" onClose={vi.fn()} onConfirm={onConfirm} />,
    );

    await user.type(screen.getByTestId('moderation-reason'), 'Looks good');
    await user.click(screen.getByTestId('confirm-moderation'));

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('Looks good'));
  });

  it('shows the error returned by onConfirm and leaves the dialog open', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockRejectedValue(new Error('The organisation was already verified'));

    render(
      <ModerationDialog action="approve" itemLabel="this item" onClose={vi.fn()} onConfirm={onConfirm} />,
    );

    await user.click(screen.getByTestId('confirm-moderation'));

    expect(await screen.findByRole('alert')).toHaveTextContent('The organisation was already verified');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('renders nothing when there is no pending action', () => {
    render(<ModerationDialog action={null} itemLabel="this item" onClose={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
