import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { EventItem } from '../src/api/types';
import { BookingModal } from '../src/components/BookingModal';

const sampleEvent: EventItem = {
  id: 'evt-99',
  eventCode: 'JAZZ-27',
  name: 'Jazz Night',
  venue: 'Blue Note',
  category: 'CONCERT',
  startsAt: '2027-04-01T18:00:00.000Z',
  ticketPrice: 100000, // INR 1,000
  totalSeats: 50,
  seatsAvailable: 2,
  soldOut: false,
  started: false,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const server = setupServer(
  http.post('http://localhost:4000/api/events/evt-99/book', async ({ request }) => {
    const body = (await request.json()) as { tickets: number };
    return HttpResponse.json(
      {
        booking: {
          id: 'bk-1',
          userId: 'u-1',
          eventId: 'evt-99',
          tickets: body.tickets,
          ticketPriceAtBooking: 100000,
          totalPrice: body.tickets * 100000,
          bookedAt: '2026-12-12T10:00:00.000Z',
          status: 'CONFIRMED',
          cancelledAt: null,
          cancellable: true,
          event: {
            id: 'evt-99',
            eventCode: 'JAZZ-27',
            name: 'Jazz Night',
            venue: 'Blue Note',
            category: 'CONCERT',
            startsAt: '2027-04-01T18:00:00.000Z',
            deleted: false,
          },
        },
      },
      { status: 201 },
    );
  }),
);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('BookingModal', () => {
  it('should enforce min 1 and max seatsAvailable, update live total, and submit booking', async () => {
    const user = userEvent.setup();
    const onBooked = vi.fn();

    render(
      <BookingModal
        event={sampleEvent}
        onClose={vi.fn()}
        onBooked={onBooked}
        onRefreshEvents={vi.fn()}
      />,
    );

    const decBtn = screen.getByRole('button', { name: /decrease tickets/i });
    const incBtn = screen.getByRole('button', { name: /increase tickets/i });

    expect(decBtn).toBeDisabled();
    expect(screen.getByTestId('booking-total')).toHaveTextContent('1,000');

    await user.click(incBtn);
    expect(screen.getByTestId('booking-total')).toHaveTextContent('2,000');
    expect(incBtn).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /confirm booking/i }));
    await waitFor(() => {
      expect(onBooked).toHaveBeenCalledWith(expect.objectContaining({ tickets: 2 }));
    });
  });
});
