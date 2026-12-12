import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EventItem } from '../src/api/types';
import { EventCard } from '../src/components/EventCard';

const baseEvent: EventItem = {
  id: 'evt-1',
  eventCode: 'CONF-27',
  name: 'CraftConf India',
  venue: 'Tech Park, Pune',
  category: 'CONFERENCE',
  startsAt: '2027-03-10T10:00:00.000Z',
  ticketPrice: 150000,
  totalSeats: 100,
  seatsAvailable: 3,
  soldOut: false,
  started: false,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('EventCard', () => {
  it('should display low-stock indicator and enabled Book button when seats are available', () => {
    render(<EventCard event={baseEvent} onBookClick={vi.fn()} />);

    expect(screen.getByText('Only 3 left!')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: /book craftconf india/i });
    expect(button).toBeEnabled();
  });

  it('should disable Book button when event is sold out', () => {
    render(
      <EventCard
        event={{ ...baseEvent, seatsAvailable: 0, soldOut: true }}
        onBookClick={vi.fn()}
      />,
    );

    const button = screen.getByRole('button', { name: /sold out/i });
    expect(button).toBeDisabled();
  });

  it('should disable Book button when event has already started', () => {
    render(<EventCard event={{ ...baseEvent, started: true }} onBookClick={vi.fn()} />);

    const button = screen.getByRole('button', { name: /event started/i });
    expect(button).toBeDisabled();
  });
});
