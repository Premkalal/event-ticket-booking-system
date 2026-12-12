import { EventCategory, Prisma, PrismaClient } from '@prisma/client';
import { ConflictError, NotFoundError, ValidationError } from '../errors/AppError';

export interface EventRecord {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAt: Date;
  ticketPrice: number;
  totalSeats: number;
  seatsAvailable: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface CreateEventRecordInput {
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAt: Date;
  ticketPrice: number;
  totalSeats: number;
}

export interface UpdateEventRecordInput {
  eventCode?: string;
  name?: string;
  venue?: string;
  category?: EventCategory;
  startsAt?: Date;
  ticketPrice?: number;
  totalSeats?: number;
}

export interface ListEventsFilter {
  now: Date;
  includePast?: boolean;
  page: number;
  pageSize: number;
}

export interface SearchEventsFilter {
  now: Date;
  name?: string;
  venue?: string;
  category?: EventCategory;
  dateFrom?: Date;
  dateTo?: Date;
  minPrice?: number;
  maxPrice?: number;
  page: number;
  pageSize: number;
}

export interface PaginatedEventRecords {
  items: EventRecord[];
  total: number;
}

export interface SoftDeleteResult {
  cancelledBookingsCount: number;
}

/**
 * Persistence contract for events.
 */
export interface IEventRepository {
  findByCode(eventCode: string): Promise<EventRecord | null>;
  findById(id: string): Promise<EventRecord | null>;
  create(data: CreateEventRecordInput): Promise<EventRecord>;
  findMany(filter: ListEventsFilter): Promise<PaginatedEventRecords>;
  searchUpcoming(filter: SearchEventsFilter): Promise<PaginatedEventRecords>;
  updateAtomically(id: string, data: UpdateEventRecordInput, now: Date): Promise<EventRecord>;
  softDeleteAndCancelBookings(id: string, now: Date): Promise<SoftDeleteResult>;
  addSeatsAtomically(id: string, seats: number, now: Date): Promise<EventRecord>;
}

export class PrismaEventRepository implements IEventRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findByCode(eventCode: string): Promise<EventRecord | null> {
    return this.prisma.event.findUnique({ where: { eventCode } });
  }

  async findById(id: string): Promise<EventRecord | null> {
    return this.prisma.event.findFirst({
      where: { id, deletedAt: null },
    });
  }

  async create(data: CreateEventRecordInput): Promise<EventRecord> {
    return this.prisma.event.create({
      data: {
        eventCode: data.eventCode,
        name: data.name,
        venue: data.venue,
        category: data.category,
        startsAt: data.startsAt,
        ticketPrice: data.ticketPrice,
        totalSeats: data.totalSeats,
        seatsAvailable: data.totalSeats,
      },
    });
  }

  async findMany(filter: ListEventsFilter): Promise<PaginatedEventRecords> {
    const where: Prisma.EventWhereInput = {
      deletedAt: null,
      ...(filter.includePast ? {} : { startsAt: { gt: filter.now } }),
    };

    const [items, total] = await Promise.all([
      this.prisma.event.findMany({
        where,
        orderBy: { startsAt: 'asc' },
        skip: (filter.page - 1) * filter.pageSize,
        take: filter.pageSize,
      }),
      this.prisma.event.count({ where }),
    ]);

    return { items, total };
  }

  async searchUpcoming(filter: SearchEventsFilter): Promise<PaginatedEventRecords> {
    const conditions: Prisma.Sql[] = [
      Prisma.sql`deleted_at IS NULL`,
      Prisma.sql`starts_at > ${filter.now}`,
    ];

    // Use STRPOS with LOWER instead of LIKE/ILIKE so '%' and '_' are matched as literals.
    if (filter.name) {
      conditions.push(Prisma.sql`STRPOS(LOWER(name), LOWER(${filter.name})) > 0`);
    }
    if (filter.venue) {
      conditions.push(Prisma.sql`STRPOS(LOWER(venue), LOWER(${filter.venue})) > 0`);
    }
    if (filter.category) {
      conditions.push(Prisma.sql`category = ${filter.category}::"EventCategory"`);
    }
    if (filter.dateFrom && filter.dateFrom.getTime() > filter.now.getTime()) {
      conditions.push(Prisma.sql`starts_at >= ${filter.dateFrom}`);
    }
    if (filter.dateTo) {
      conditions.push(Prisma.sql`starts_at <= ${filter.dateTo}`);
    }
    if (filter.minPrice !== undefined) {
      conditions.push(Prisma.sql`ticket_price >= ${filter.minPrice}`);
    }
    if (filter.maxPrice !== undefined) {
      conditions.push(Prisma.sql`ticket_price <= ${filter.maxPrice}`);
    }

    const whereClause = Prisma.join(conditions, ' AND ');
    const offset = (filter.page - 1) * filter.pageSize;

    const [items, countRows] = await Promise.all([
      this.prisma.$queryRaw<EventRecord[]>(Prisma.sql`
        SELECT
          id,
          event_code AS "eventCode",
          name,
          venue,
          category,
          starts_at AS "startsAt",
          ticket_price AS "ticketPrice",
          total_seats AS "totalSeats",
          seats_available AS "seatsAvailable",
          created_at AS "createdAt",
          updated_at AS "updatedAt",
          deleted_at AS "deletedAt"
        FROM events
        WHERE ${whereClause}
        ORDER BY starts_at ASC
        LIMIT ${filter.pageSize}
        OFFSET ${offset}
      `),
      this.prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
        SELECT COUNT(*)::int AS total
        FROM events
        WHERE ${whereClause}
      `),
    ]);

    return { items, total: countRows[0]?.total ?? 0 };
  }

  async updateAtomically(
    id: string,
    data: UpdateEventRecordInput,
    now: Date,
  ): Promise<EventRecord> {
    return this.prisma.$transaction(async (tx) => {
      // Lock the row so concurrent bookings cannot invalidate booked-seat invariants.
      const rows = await tx.$queryRaw<EventRecord[]>(Prisma.sql`
        SELECT
          id,
          event_code AS "eventCode",
          name,
          venue,
          category,
          starts_at AS "startsAt",
          ticket_price AS "ticketPrice",
          total_seats AS "totalSeats",
          seats_available AS "seatsAvailable",
          created_at AS "createdAt",
          updated_at AS "updatedAt",
          deleted_at AS "deletedAt"
        FROM events
        WHERE id = ${id}::uuid AND deleted_at IS NULL
        FOR UPDATE
      `);

      const existing = rows[0];
      if (!existing) {
        throw new NotFoundError('Event not found', 'EVENT_NOT_FOUND');
      }

      if (data.eventCode !== undefined && data.eventCode !== existing.eventCode) {
        const collision = await tx.event.findUnique({ where: { eventCode: data.eventCode } });
        if (collision && collision.id !== id) {
          throw new ConflictError(
            `An event with code "${data.eventCode}" already exists`,
            'DUPLICATE_EVENT_CODE',
          );
        }
      }

      if (data.startsAt !== undefined) {
        if (existing.startsAt.getTime() <= now.getTime()) {
          throw new ConflictError(
            'Cannot edit the schedule of a past or started event',
            'EVENT_ALREADY_STARTED',
          );
        }
        if (data.startsAt.getTime() <= now.getTime()) {
          throw new ValidationError('Updated start time must be in the future', [
            { field: 'startsAt', message: 'startsAt must be in the future' },
          ]);
        }
      }

      let nextSeatsAvailable = existing.seatsAvailable;
      if (data.totalSeats !== undefined) {
        const booked = existing.totalSeats - existing.seatsAvailable;
        if (data.totalSeats < booked) {
          throw new ConflictError(
            `Cannot reduce totalSeats below ${booked} already booked seats`,
            'SEATS_CONFLICT',
          );
        }
        nextSeatsAvailable = data.totalSeats - booked;
      }

      return tx.event.update({
        where: { id },
        data: {
          ...(data.eventCode !== undefined ? { eventCode: data.eventCode } : {}),
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.venue !== undefined ? { venue: data.venue } : {}),
          ...(data.category !== undefined ? { category: data.category } : {}),
          ...(data.startsAt !== undefined ? { startsAt: data.startsAt } : {}),
          ...(data.ticketPrice !== undefined ? { ticketPrice: data.ticketPrice } : {}),
          ...(data.totalSeats !== undefined
            ? { totalSeats: data.totalSeats, seatsAvailable: nextSeatsAvailable }
            : {}),
        },
      });
    });
  }

  async softDeleteAndCancelBookings(id: string, now: Date): Promise<SoftDeleteResult> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.event.updateMany({
        where: { id, deletedAt: null },
        data: { deletedAt: now },
      });

      if (updated.count === 0) {
        throw new NotFoundError('Event not found', 'EVENT_NOT_FOUND');
      }

      const cancelled = await tx.booking.updateMany({
        where: { eventId: id, status: 'CONFIRMED' },
        data: { status: 'CANCELLED', cancelledAt: now },
      });

      return { cancelledBookingsCount: cancelled.count };
    });
  }

  async addSeatsAtomically(id: string, seats: number, now: Date): Promise<EventRecord> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<EventRecord[]>(Prisma.sql`
        SELECT
          id,
          event_code AS "eventCode",
          name,
          venue,
          category,
          starts_at AS "startsAt",
          ticket_price AS "ticketPrice",
          total_seats AS "totalSeats",
          seats_available AS "seatsAvailable",
          created_at AS "createdAt",
          updated_at AS "updatedAt",
          deleted_at AS "deletedAt"
        FROM events
        WHERE id = ${id}::uuid AND deleted_at IS NULL
        FOR UPDATE
      `);

      const existing = rows[0];
      if (!existing) {
        throw new NotFoundError('Event not found', 'EVENT_NOT_FOUND');
      }

      if (existing.startsAt.getTime() <= now.getTime()) {
        throw new ConflictError(
          'Cannot add seats to a past or started event',
          'EVENT_ALREADY_STARTED',
        );
      }

      return tx.event.update({
        where: { id },
        data: {
          totalSeats: { increment: seats },
          seatsAvailable: { increment: seats },
        },
      });
    });
  }
}
