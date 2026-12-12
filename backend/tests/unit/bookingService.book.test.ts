import { FixedClock } from '../../src/domain/clock';
import { ConflictError, NotFoundError, ValidationError } from '../../src/errors/AppError';
import { BookingService } from '../../src/services/booking.service';
import {
  BookingWithEventRecord,
  IBookingRepository,
} from '../../src/repositories/booking.repository';
import { EventRecord } from '../../src/repositories/event.repository';

class InMemoryBookingRepository implements IBookingRepository {
  public events: EventRecord[] = [];
  public bookings: BookingWithEventRecord[] = [];

  async findEventForBooking(eventId: string): Promise<EventRecord | null> {
    return this.events.find((e) => e.id === eventId && e.deletedAt === null) ?? null;
  }

  async bookAtomically(params: {
    userId: string;
    eventId: string;
    tickets: number;
    now: Date;
  }): Promise<BookingWithEventRecord> {
    const evt = this.events.find((e) => e.id === params.eventId && e.deletedAt === null);
    if (!evt) {
      throw new NotFoundError('Event not found', 'EVENT_NOT_FOUND');
    }
    if (evt.startsAt.getTime() <= params.now.getTime()) {
      throw new ConflictError('Event has already started', 'EVENT_ALREADY_STARTED');
    }
    if (evt.seatsAvailable < params.tickets) {
      throw new ConflictError(`Only ${evt.seatsAvailable} seats left`, 'SEATS_UNAVAILABLE');
    }
    evt.seatsAvailable -= params.tickets;
    const record: BookingWithEventRecord = {
      id: `bk-${this.bookings.length + 1}`,
      userId: params.userId,
      eventId: evt.id,
      tickets: params.tickets,
      ticketPriceAtBooking: evt.ticketPrice,
      totalPrice: evt.ticketPrice * params.tickets,
      bookedAt: params.now,
      status: 'CONFIRMED',
      cancelledAt: null,
      event: {
        id: evt.id,
        eventCode: evt.eventCode,
        name: evt.name,
        venue: evt.venue,
        category: evt.category,
        startsAt: evt.startsAt,
        deletedAt: evt.deletedAt,
      },
    };
    this.bookings.push(record);
    return record;
  }

  async findByUserId(): Promise<{ items: BookingWithEventRecord[]; total: number }> {
    return { items: this.bookings, total: this.bookings.length };
  }

  async cancelAtomically(
    bookingId: string,
    userId: string,
    now: Date,
  ): Promise<BookingWithEventRecord> {
    const booking = this.bookings.find((b) => b.id === bookingId);
    if (!booking || booking.userId !== userId) {
      throw new NotFoundError('Booking not found', 'BOOKING_NOT_FOUND');
    }
    booking.status = 'CANCELLED';
    booking.cancelledAt = now;
    return booking;
  }
}

describe('BookingService.bookTickets (unit)', () => {
  const fixedNow = new Date('2026-06-01T10:00:00.000Z');

  it('should enforce check order: 404 missing -> 409 started -> 400 invalid tickets -> 409 unavailable -> 201', async () => {
    const repo = new InMemoryBookingRepository();
    const clock = new FixedClock(fixedNow);
    const service = new BookingService(repo, clock);

    await expect(service.bookTickets('u-1', 'missing-evt', 0)).rejects.toBeInstanceOf(NotFoundError);

    repo.events.push({
      id: 'past-evt',
      eventCode: 'PAST-1',
      name: 'Past',
      venue: 'V',
      category: 'CONCERT',
      startsAt: new Date('2026-05-01T10:00:00.000Z'),
      ticketPrice: 1000,
      totalSeats: 10,
      seatsAvailable: 10,
      createdAt: fixedNow,
      updatedAt: fixedNow,
      deletedAt: null,
    });

    await expect(service.bookTickets('u-1', 'past-evt', 0)).rejects.toMatchObject({
      statusCode: 409,
      code: 'EVENT_ALREADY_STARTED',
    });

    repo.events.push({
      id: 'up-evt',
      eventCode: 'UP-1',
      name: 'Upcoming',
      venue: 'V',
      category: 'CONCERT',
      startsAt: new Date('2026-07-01T10:00:00.000Z'),
      ticketPrice: 25000,
      totalSeats: 10,
      seatsAvailable: 3,
      createdAt: fixedNow,
      updatedAt: fixedNow,
      deletedAt: null,
    });

    await expect(service.bookTickets('u-1', 'up-evt', 1.5)).rejects.toBeInstanceOf(ValidationError);
    await expect(service.bookTickets('u-1', 'up-evt', '2')).rejects.toBeInstanceOf(ValidationError);
    await expect(service.bookTickets('u-1', 'up-evt', 4)).rejects.toMatchObject({
      statusCode: 409,
      code: 'SEATS_UNAVAILABLE',
    });

    const booking = await service.bookTickets('u-1', 'up-evt', 3);
    expect(booking.totalPrice).toBe(75000);
    expect(booking.ticketPriceAtBooking).toBe(25000);
    expect(booking.status).toBe('CONFIRMED');
  });
});
