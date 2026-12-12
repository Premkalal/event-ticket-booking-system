import { FixedClock } from '../../src/domain/clock';
import { ConflictError, ValidationError } from '../../src/errors/AppError';
import {
  EventRecord,
  IEventRepository,
  ListEventsFilter,
  PaginatedEventRecords,
  SearchEventsFilter,
} from '../../src/repositories/event.repository';
import { EventService } from '../../src/services/event.service';

class InMemoryEventRepository implements IEventRepository {
  public events: EventRecord[] = [];

  async findByCode(eventCode: string): Promise<EventRecord | null> {
    return this.events.find((e) => e.eventCode === eventCode) ?? null;
  }

  async findById(id: string): Promise<EventRecord | null> {
    return this.events.find((e) => e.id === id && e.deletedAt === null) ?? null;
  }

  async findMany(_filter: ListEventsFilter): Promise<PaginatedEventRecords> {
    return { items: this.events, total: this.events.length };
  }

  async searchUpcoming(_filter: SearchEventsFilter): Promise<PaginatedEventRecords> {
    return { items: this.events, total: this.events.length };
  }

  async updateAtomically(): Promise<EventRecord> {
    throw new Error('Not used in create unit tests');
  }

  async softDeleteAndCancelBookings(): Promise<{ cancelledBookingsCount: number }> {
    throw new Error('Not used in create unit tests');
  }

  async addSeatsAtomically(): Promise<EventRecord> {
    throw new Error('Not used in create unit tests');
  }

  async create(data: {
    eventCode: string;
    name: string;
    venue: string;
    category: EventRecord['category'];
    startsAt: Date;
    ticketPrice: number;
    totalSeats: number;
  }): Promise<EventRecord> {
    const now = new Date('2026-06-01T10:00:00.000Z');
    const created: EventRecord = {
      id: `evt-${this.events.length + 1}`,
      eventCode: data.eventCode,
      name: data.name,
      venue: data.venue,
      category: data.category,
      startsAt: data.startsAt,
      ticketPrice: data.ticketPrice,
      totalSeats: data.totalSeats,
      seatsAvailable: data.totalSeats,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.events.push(created);
    return created;
  }
}

describe('EventService.createEvent (unit)', () => {
  const fixedNow = new Date('2026-06-01T10:00:00.000Z');

  it('should normalize eventCode uppercase/trimmed, set seatsAvailable = totalSeats, and return DTO', async () => {
    const repo = new InMemoryEventRepository();
    const clock = new FixedClock(fixedNow);
    const service = new EventService(repo, clock);

    const created = await service.createEvent({
      eventCode: '  rock-2026  ',
      name: '  Rock Night  ',
      venue: '  City Arena ',
      category: 'CONCERT',
      startsAt: new Date('2026-07-01T18:00:00.000Z'),
      ticketPrice: 149900,
      totalSeats: 250,
    });

    expect(created.eventCode).toBe('ROCK-2026');
    expect(created.name).toBe('Rock Night');
    expect(created.venue).toBe('City Arena');
    expect(created.seatsAvailable).toBe(250);
    expect(created.soldOut).toBe(false);
    expect(created.started).toBe(false);
  });

  it('should throw ConflictError DUPLICATE_EVENT_CODE when normalized code already exists', async () => {
    const repo = new InMemoryEventRepository();
    const clock = new FixedClock(fixedNow);
    const service = new EventService(repo, clock);

    await service.createEvent({
      eventCode: 'CONF-01',
      name: 'Tech Conf',
      venue: 'Hall A',
      category: 'CONFERENCE',
      startsAt: new Date('2026-07-01T18:00:00.000Z'),
      ticketPrice: 50000,
      totalSeats: 100,
    });

    await expect(
      service.createEvent({
        eventCode: '  conf-01 ',
        name: 'Another Conf',
        venue: 'Hall B',
        category: 'CONFERENCE',
        startsAt: new Date('2026-08-01T18:00:00.000Z'),
        ticketPrice: 60000,
        totalSeats: 50,
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'DUPLICATE_EVENT_CODE',
    });

    await expect(
      service.createEvent({
        eventCode: 'conf-01',
        name: 'Dup',
        venue: 'Hall B',
        category: 'CONFERENCE',
        startsAt: new Date('2026-08-01T18:00:00.000Z'),
        ticketPrice: 60000,
        totalSeats: 50,
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('should reject startsAt in the past or equal to now using Clock', async () => {
    const repo = new InMemoryEventRepository();
    const clock = new FixedClock(fixedNow);
    const service = new EventService(repo, clock);

    await expect(
      service.createEvent({
        eventCode: 'PAST-01',
        name: 'Past Show',
        venue: 'Arena',
        category: 'THEATRE',
        startsAt: new Date('2026-06-01T10:00:00.000Z'),
        ticketPrice: 1000,
        totalSeats: 10,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
