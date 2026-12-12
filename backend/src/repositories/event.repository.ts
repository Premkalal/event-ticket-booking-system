import { EventCategory, PrismaClient } from '@prisma/client';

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

/**
 * Persistence contract for events.
 */
export interface IEventRepository {
  findByCode(eventCode: string): Promise<EventRecord | null>;
  findById(id: string): Promise<EventRecord | null>;
  create(data: CreateEventRecordInput): Promise<EventRecord>;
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
}
