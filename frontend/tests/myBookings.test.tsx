import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider } from '../src/context/AuthContext';
import { ToastProvider } from '../src/context/ToastContext';
import { MyBookingsPage } from '../src/pages/MyBookingsPage';

const server = setupServer(
  http.get('http://localhost:4000/api/bookings/me', () => {
    return HttpResponse.json({
      bookings: [
        {
          id: 'bk-cancellable',
          userId: 'u-1',
          eventId: 'evt-1',
          tickets: 2,
          ticketPriceAtBooking: 50000,
          totalPrice: 100000,
          bookedAt: '2026-12-10T10:00:00.000Z',
          status: 'CONFIRMED',
          cancelledAt: null,
          cancellable: true,
          event: {
            id: 'evt-1',
            eventCode: 'UP-01',
            name: 'Upcoming Concert',
            venue: 'Arena',
            category: 'CONCERT',
            startsAt: '2027-05-01T18:00:00.000Z',
            deleted: false,
          },
        },
        {
          id: 'bk-cancelled',
          userId: 'u-1',
          eventId: 'evt-2',
          tickets: 1,
          ticketPriceAtBooking: 50000,
          totalPrice: 50000,
          bookedAt: '2026-12-09T10:00:00.000Z',
          status: 'CANCELLED',
          cancelledAt: '2026-12-09T12:00:00.000Z',
          cancellable: false,
          event: {
            id: 'evt-2',
            eventCode: 'CAN-02',
            name: 'Cancelled Show',
            venue: 'Hall',
            category: 'THEATRE',
            startsAt: '2027-06-01T18:00:00.000Z',
            deleted: false,
          },
        },
      ],
      pagination: { page: 1, pageSize: 10, total: 2, totalPages: 1 },
    });
  }),
  http.post('http://localhost:4000/api/bookings/bk-cancellable/cancel', () => {
    return HttpResponse.json({
      booking: {
        id: 'bk-cancellable',
        userId: 'u-1',
        eventId: 'evt-1',
        tickets: 2,
        ticketPriceAtBooking: 50000,
        totalPrice: 100000,
        bookedAt: '2026-12-10T10:00:00.000Z',
        status: 'CANCELLED',
        cancelledAt: '2026-12-12T10:00:00.000Z',
        cancellable: false,
        event: {
          id: 'evt-1',
          eventCode: 'UP-01',
          name: 'Upcoming Concert',
          venue: 'Arena',
          category: 'CONCERT',
          startsAt: '2027-05-01T18:00:00.000Z',
          deleted: false,
        },
      },
    });
  }),
);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('MyBookingsPage', () => {
  it('should render Cancel button only on cancellable bookings and cancel after confirmation', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter>
            <MyBookingsPage />
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>,
    );

    expect(await screen.findByText('Upcoming Concert')).toBeInTheDocument();
    expect(screen.getByText('Cancelled Show')).toBeInTheDocument();

    const cancelButtons = screen.getAllByRole('button', { name: /^cancel$/i });
    expect(cancelButtons).toHaveLength(1);

    await user.click(cancelButtons[0]!);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /yes, cancel booking/i }));
    await waitFor(() => {
      expect(screen.queryAllByRole('button', { name: /^cancel$/i })).toHaveLength(0);
    });
  });
});
