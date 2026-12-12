import { BookingStatus, EventCategory } from '@prisma/client';
import { Clock } from '../domain/clock';
import { ConflictError, NotFoundError, ValidationError } from '../errors/AppError';
import {
  BookingWithEventRecord,
  IBookingRepository,
} from '../repositories/booking.repository';
import { bookTicketsBodySchema } from '../validation/booking.validation';

export interface BookingDto {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  ticketPriceAtBooking: number;
  totalPrice: number;
  bookedAt: Date;
  status: BookingStatus;
  cancelledAt: Date | null;
  cancellable: boolean;
  event: {
    id: string;
    eventCode: string;
    name: string;
    venue: string;
    category: EventCategory;
    startsAt: Date;
    deleted: boolean;
  };
}

export interface PaginatedBookingsDto {
  bookings: BookingDto[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

/**
 * Business rules for ticket reservations, booking history, and cancellations.
 */
export class BookingService {
  constructor(
    private readonly bookingRepository: IBookingRepository,
    private readonly clock: Clock,
  ) {}

  /**
   * Books tickets for an upcoming event, enforcing exact check order:
   * 1. event exists/not deleted -> 2. not started -> 3. valid whole-number tickets
   * -> 4. sufficient seats -> 5. atomic DB decrement + snapshot booking record.
   */
  async bookTickets(userId: string, eventId: string, rawTickets: unknown): Promise<BookingDto> {
    const now = this.clock.now();

    const event = await this.bookingRepository.findEventForBooking(eventId);
    if (!event) {
      throw new NotFoundError('Event not found', 'EVENT_NOT_FOUND');
    }

    if (event.startsAt.getTime() <= now.getTime()) {
      throw new ConflictError(
        'Cannot book an event that has already started',
        'EVENT_ALREADY_STARTED',
      );
    }

    const parsed = bookTicketsBodySchema.safeParse({ tickets: rawTickets });
    if (!parsed.success) {
      throw new ValidationError(
        'Invalid ticket quantity',
        parsed.error.issues.map((issue) => ({
          field: issue.path.join('.') || 'tickets',
          message: issue.message,
        })),
      );
    }
    const { tickets } = parsed.data;

    if (tickets > event.seatsAvailable) {
      const message =
        event.seatsAvailable === 0
          ? 'Event is sold out (0 seats left)'
          : `Only ${event.seatsAvailable} seats left`;
      throw new ConflictError(message, 'SEATS_UNAVAILABLE');
    }

    const created = await this.bookingRepository.bookAtomically({
      userId,
      eventId,
      tickets,
      now,
    });

    return this.toBookingDto(created, now);
  }

  /**
   * Lists the authenticated user's bookings newest-first with pagination.
   */
  async getMyBookings(
    userId: string,
    page: number,
    pageSize: number,
  ): Promise<PaginatedBookingsDto> {
    const now = this.clock.now();
    const result = await this.bookingRepository.findByUserId(userId, page, pageSize);
    return {
      bookings: result.items.map((item) => this.toBookingDto(item, now)),
      pagination: {
        page,
        pageSize,
        total: result.total,
        totalPages: result.total === 0 ? 0 : Math.ceil(result.total / pageSize),
      },
    };
  }

  /**
   * Cancels an owner's upcoming CONFIRMED booking atomically and restores its seats.
   */
  async cancelBooking(bookingId: string, userId: string): Promise<BookingDto> {
    const now = this.clock.now();
    const cancelled = await this.bookingRepository.cancelAtomically(bookingId, userId, now);
    return this.toBookingDto(cancelled, now);
  }

  private toBookingDto(record: BookingWithEventRecord, now: Date): BookingDto {
    const isDeleted = record.event.deletedAt !== null;
    const isUpcoming = record.event.startsAt.getTime() > now.getTime();
    return {
      id: record.id,
      userId: record.userId,
      eventId: record.eventId,
      tickets: record.tickets,
      ticketPriceAtBooking: record.ticketPriceAtBooking,
      totalPrice: record.totalPrice,
      bookedAt: record.bookedAt,
      status: record.status,
      cancelledAt: record.cancelledAt,
      cancellable: record.status === 'CONFIRMED' && !isDeleted && isUpcoming,
      event: {
        id: record.event.id,
        eventCode: record.event.eventCode,
        name: record.event.name,
        venue: record.event.venue,
        category: record.event.category,
        startsAt: record.event.startsAt,
        deleted: isDeleted,
      },
    };
  }
}
