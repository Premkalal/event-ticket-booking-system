import { EventCategory } from '@prisma/client';
import { Clock } from '../domain/clock';
import { ConflictError, ValidationError } from '../errors/AppError';
import { EventRecord, IEventRepository } from '../repositories/event.repository';

export interface EventDto {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAt: Date;
  ticketPrice: number;
  totalSeats: number;
  seatsAvailable: number;
  soldOut: boolean;
  started: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateEventParams {
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAt: Date;
  ticketPrice: number;
  totalSeats: number;
}

/**
 * Encapsulates event lifecycle business rules (creation, querying, updating, soft deletion, seat scaling).
 */
export class EventService {
  constructor(
    private readonly eventRepository: IEventRepository,
    private readonly clock: Clock,
  ) {}

  /**
   * Creates a new upcoming event with normalized uppercase eventCode and full initial availability.
   */
  async createEvent(params: CreateEventParams): Promise<EventDto> {
    const normalizedCode = params.eventCode.trim().toUpperCase();
    const now = this.clock.now();

    if (params.startsAt.getTime() <= now.getTime()) {
      throw new ValidationError('Event start time must be in the future', [
        { field: 'startsAt', message: 'startsAt must be in the future' },
      ]);
    }

    const existing = await this.eventRepository.findByCode(normalizedCode);
    if (existing) {
      throw new ConflictError(
        `An event with code "${normalizedCode}" already exists`,
        'DUPLICATE_EVENT_CODE',
      );
    }

    const created = await this.eventRepository.create({
      eventCode: normalizedCode,
      name: params.name.trim(),
      venue: params.venue.trim(),
      category: params.category,
      startsAt: params.startsAt,
      ticketPrice: params.ticketPrice,
      totalSeats: params.totalSeats,
    });

    return this.toEventDto(created, now);
  }

  private toEventDto(record: EventRecord, now: Date): EventDto {
    return {
      id: record.id,
      eventCode: record.eventCode,
      name: record.name,
      venue: record.venue,
      category: record.category,
      startsAt: record.startsAt,
      ticketPrice: record.ticketPrice,
      totalSeats: record.totalSeats,
      seatsAvailable: record.seatsAvailable,
      soldOut: record.seatsAvailable === 0,
      started: record.startsAt.getTime() <= now.getTime(),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
}
