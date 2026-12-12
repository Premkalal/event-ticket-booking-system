import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider } from '../src/context/AuthContext';
import { ToastProvider } from '../src/context/ToastContext';
import { DashboardPage } from '../src/pages/DashboardPage';

const sampleEvents = [
  {
    id: 'evt-1',
    eventCode: 'INDIE-27',
    name: 'Indie Horizon Live',
    venue: 'Pune Amphitheatre',
    category: 'CONCERT',
    startsAt: '2027-02-14T14:00:00.000Z',
    ticketPrice: 149900,
    totalSeats: 200,
    seatsAvailable: 42,
    soldOut: false,
    started: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

const server = setupServer(
  http.get('http://localhost:4000/api/events', () => {
    return HttpResponse.json({
      events: sampleEvents,
      pagination: { page: 1, pageSize: 9, total: 1, totalPages: 1 },
    });
  }),
  http.get('http://localhost:4000/api/events/search', ({ request }) => {
    const url = new URL(request.url);
    const name = url.searchParams.get('name') ?? '';
    const matches = sampleEvents.filter((e) =>
      e.name.toLowerCase().includes(name.toLowerCase()),
    );
    return HttpResponse.json({
      events: matches,
      pagination: { page: 1, pageSize: 9, total: matches.length, totalPages: matches.length ? 1 : 0 },
    });
  }),
);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('DashboardPage', () => {
  it('should render upcoming events, filter via search, and show empty state with clear filters', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter>
            <DashboardPage />
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>,
    );

    expect(await screen.findByText('Indie Horizon Live')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/event name/i), 'Nonexistent');

    await waitFor(
      () => {
        expect(screen.getByText(/no matching events found/i)).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    const clearButtons = screen.getAllByRole('button', { name: /^clear filters$/i });
    await user.click(clearButtons[0]!);

    expect(await screen.findByText('Indie Horizon Live')).toBeInTheDocument();
  });
});
