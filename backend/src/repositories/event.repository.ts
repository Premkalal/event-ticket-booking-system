import { EventCategory, Prisma, PrismaClient } from '@prisma/client';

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

/**
 * Persistence contract for events.
 */
export interface IEventRepository {
  findByCode(eventCode: string): Promise<EventRecord | null>;
  findById(id: string): Promise<EventRecord | null>;
  create(data: CreateEventRecordInput): Promise<EventRecord>;
  findMany(filter: ListEventsFilter): Promise<PaginatedEventRecords>;
  searchUpcoming(filter: SearchEventsFilter): Promise<PaginatedEventRecords>;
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
}
