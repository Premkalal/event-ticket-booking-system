import { BookingStatus, EventCategory, Prisma, PrismaClient } from '@prisma/client';
import { ConflictError, NotFoundError } from '../errors/AppError';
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
}
