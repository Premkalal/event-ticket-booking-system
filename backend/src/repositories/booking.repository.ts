import { BookingStatus, EventCategory, Prisma, PrismaClient } from '@prisma/client';
import { ConflictError, ForbiddenError, NotFoundError } from '../errors/AppError';
import { EventRecord } from './event.repository';

export interface BookingEventSummary {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAt: Date;
  deletedAt: Date | null;
}

export interface BookingWithEventRecord {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  ticketPriceAtBooking: number;
  totalPrice: number;
  bookedAt: Date;
  status: BookingStatus;
  cancelledAt: Date | null;
  event: BookingEventSummary;
}

export interface BookAtomicallyParams {
  userId: string;
  eventId: string;
  tickets: number;
  now: Date;
}

export interface PaginatedBookingsResult {
  items: BookingWithEventRecord[];
  total: number;
}

/**
 * Persistence contract for bookings, ensuring atomic seat reservation and restoration.
 */
export interface IBookingRepository {
  findEventForBooking(eventId: string): Promise<EventRecord | null>;
  bookAtomically(params: BookAtomicallyParams): Promise<BookingWithEventRecord>;
  findByUserId(userId: string, page: number, pageSize: number): Promise<PaginatedBookingsResult>;
  cancelAtomically(bookingId: string, userId: string, now: Date): Promise<BookingWithEventRecord>;
}

const BOOKING_EVENT_SELECT = {
  id: true,
  eventCode: true,
  name: true,
  venue: true,
  category: true,
  startsAt: true,
  deletedAt: true,
} as const;

export class PrismaBookingRepository implements IBookingRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findEventForBooking(eventId: string): Promise<EventRecord | null> {
    return this.prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
    });
  }

  async bookAtomically(params: BookAtomicallyParams): Promise<BookingWithEventRecord> {
    return this.prisma.$transaction(async (tx) => {
      // Atomic conditional decrement guarantees seats_available never goes negative under concurrency.
      const updated = await tx.$queryRaw<Array<{ ticketPrice: number }>>(Prisma.sql`
        UPDATE events
        SET seats_available = seats_available - ${params.tickets},
            updated_at = ${params.now}
        WHERE id = ${params.eventId}::uuid
          AND deleted_at IS NULL
          AND starts_at > ${params.now}
          AND seats_available >= ${params.tickets}
        RETURNING ticket_price AS "ticketPrice"
      `);

      const updatedRow = updated[0];
      if (!updatedRow) {
        const current = await tx.event.findFirst({
          where: { id: params.eventId, deletedAt: null },
        });
        if (!current) {
          throw new NotFoundError('Event not found', 'EVENT_NOT_FOUND');
        }
        if (current.startsAt.getTime() <= params.now.getTime()) {
          throw new ConflictError(
            'Cannot book an event that has already started',
            'EVENT_ALREADY_STARTED',
          );
        }
        const message =
          current.seatsAvailable === 0
            ? 'Event is sold out (0 seats left)'
            : `Only ${current.seatsAvailable} seats left`;
        throw new ConflictError(message, 'SEATS_UNAVAILABLE');
      }

      const ticketPriceAtBooking = updatedRow.ticketPrice;
      const totalPrice = ticketPriceAtBooking * params.tickets;

      return tx.booking.create({
        data: {
          userId: params.userId,
          eventId: params.eventId,
          tickets: params.tickets,
          ticketPriceAtBooking,
          totalPrice,
          bookedAt: params.now,
          status: 'CONFIRMED',
        },
        include: {
          event: { select: BOOKING_EVENT_SELECT },
        },
      });
    });
  }

  async findByUserId(
    userId: string,
    page: number,
    pageSize: number,
  ): Promise<PaginatedBookingsResult> {
    const where = { userId };
    const [items, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        orderBy: [{ bookedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          event: { select: BOOKING_EVENT_SELECT },
        },
      }),
      this.prisma.booking.count({ where }),
    ]);

    return { items, total };
  }

  async cancelAtomically(
    bookingId: string,
    userId: string,
    now: Date,
  ): Promise<BookingWithEventRecord> {
    return this.prisma.$transaction(async (tx) => {
      // Atomic conditional flip prevents two concurrent cancels from double-restoring seats.
      const flipped = await tx.$queryRaw<Array<{ eventId: string; tickets: number }>>(Prisma.sql`
        UPDATE bookings b
        SET status = 'CANCELLED',
            cancelled_at = ${now}
        FROM events e
        WHERE b.id = ${bookingId}::uuid
          AND b.event_id = e.id
          AND b.user_id = ${userId}::uuid
          AND b.status = 'CONFIRMED'
          AND e.deleted_at IS NULL
          AND e.starts_at > ${now}
        RETURNING b.event_id AS "eventId", b.tickets AS "tickets"
      `);

      const cancelledRow = flipped[0];
      if (!cancelledRow) {
        const existing = await tx.booking.findUnique({
          where: { id: bookingId },
          include: { event: { select: BOOKING_EVENT_SELECT } },
        });
        if (!existing) {
          throw new NotFoundError('Booking not found', 'BOOKING_NOT_FOUND');
        }
        if (existing.userId !== userId) {
          throw new ForbiddenError('You can only cancel your own bookings', 'FORBIDDEN');
        }
        if (existing.status === 'CANCELLED') {
          throw new ConflictError('Booking is already cancelled', 'ALREADY_CANCELLED');
        }
        if (existing.event.startsAt.getTime() <= now.getTime()) {
          throw new ConflictError(
            'Cannot cancel booking after the event has started',
            'EVENT_ALREADY_STARTED',
          );
        }
        throw new ConflictError('Booking cannot be cancelled', 'BOOKING_NOT_CANCELLABLE');
      }

      await tx.$executeRaw(Prisma.sql`
        UPDATE events
        SET seats_available = LEAST(total_seats, seats_available + ${cancelledRow.tickets}),
            updated_at = ${now}
        WHERE id = ${cancelledRow.eventId}::uuid
      `);

      return tx.booking.findUniqueOrThrow({
        where: { id: bookingId },
        include: { event: { select: BOOKING_EVENT_SELECT } },
      });
    });
  }
}
