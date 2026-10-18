import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import Home from './Home';

vi.mock('../../api/search', () => ({
  searchApi: {
    featured: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../../api/reference', () => ({
  referenceApi: {
    all: vi
      .fn()
      .mockResolvedValue({ activityTypes: [], causeTypes: [], physicalLevels: [], reportReasons: [] }),
  },
}));

let mockUser: { id: string } | null = null;
vi.mock('../../lib/auth', () => ({
  useAuth: () => ({ user: mockUser }),
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual<typeof import('react-router-dom')>('react-router-dom')),
  useNavigate: () => mockNavigate,
}));

function renderHome() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Home', () => {
  beforeEach(() => {
    mockUser = null;
    mockNavigate.mockClear();
  });

  it('renders the search form and value proposition', () => {
    renderHome();

    expect(screen.getByRole('heading', { name: 'Find a way to give your time' })).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Search opportunities' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Find opportunities' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Offer your time' })).toBeInTheDocument();
  });

  it('shows an empty state instead of crashing when featured returns no opportunities', async () => {
    renderHome();

    await waitFor(() => {
      expect(screen.getByText('No featured opportunities yet')).toBeInTheDocument();
    });
  });

  // The organisation call to action used to land on the volunteer sign-up form, which
  // told the reader to finish setting up "from your dashboard" — somewhere that offered
  // no way to do it. Both paths must now reach the organisation form.
  it('sends a signed-in visitor straight to the organisation form', async () => {
    mockUser = { id: 'user-1' };
    renderHome();

    await userEvent.click(screen.getByRole('button', { name: /register your organisation/i }));

    expect(mockNavigate).toHaveBeenCalledWith('/org/new');
  });

  it('sends an anonymous visitor to sign in, and back to the organisation form afterwards', async () => {
    renderHome();

    await userEvent.click(screen.getByRole('button', { name: /register your organisation/i }));

    expect(mockNavigate).toHaveBeenCalledWith('/signin?next=%2Forg%2Fnew');
  });
});
