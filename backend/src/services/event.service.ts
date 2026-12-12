import { EventCategory } from '@prisma/client';
import { Clock } from '../domain/clock';
import { ConflictError, NotFoundError, ValidationError } from '../errors/AppError';
import {
  EventRecord,
  IEventRepository,
  PaginatedEventRecords,
} from '../repositories/event.repository';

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

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PaginatedEventsDto {
  events: EventDto[];
  pagination: PaginationMeta;
}

export interface ListEventsParams {
  page: number;
  pageSize: number;
  includePast?: boolean;
}

export interface SearchEventsParams {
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

export interface UpdateEventParams {
  eventCode?: string;
  name?: string;
  venue?: string;
  category?: EventCategory;
  startsAt?: Date;
  ticketPrice?: number;
  totalSeats?: number;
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
   * Lists upcoming non-deleted events sorted ascending by start timestamp.
   */
  async listEvents(params: ListEventsParams): Promise<PaginatedEventsDto> {
    const now = this.clock.now();
    const result = await this.eventRepository.findMany({
      now,
      includePast: params.includePast,
      page: params.page,
      pageSize: params.pageSize,
    });
    return this.toPaginatedDto(result, params.page, params.pageSize, now);
  }

  /**
   * Searches upcoming non-deleted events using AND-combined filters.
   */
  async searchEvents(params: SearchEventsParams): Promise<PaginatedEventsDto> {
    const now = this.clock.now();
    const result = await this.eventRepository.searchUpcoming({
      now,
      name: params.name,
      venue: params.venue,
      category: params.category,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      minPrice: params.minPrice,
      maxPrice: params.maxPrice,
      page: params.page,
      pageSize: params.pageSize,
    });
    return this.toPaginatedDto(result, params.page, params.pageSize, now);
  }

  /**
   * Retrieves a single non-deleted event by UUID or throws NotFoundError.
   */
  async getEventById(id: string): Promise<EventDto> {
    const event = await this.eventRepository.findById(id);
    if (!event) {
      throw new NotFoundError('Event not found', 'EVENT_NOT_FOUND');
    }
    return this.toEventDto(event, this.clock.now());
  }

  /**
   * Updates an event atomically, enforcing code uniqueness, seat bounds, and schedule rules.
   */
  async updateEvent(id: string, params: UpdateEventParams): Promise<EventDto> {
    const now = this.clock.now();
    const updated = await this.eventRepository.updateAtomically(
      id,
      {
        eventCode: params.eventCode?.trim().toUpperCase(),
        name: params.name?.trim(),
        venue: params.venue?.trim(),
        category: params.category,
        startsAt: params.startsAt,
        ticketPrice: params.ticketPrice,
        totalSeats: params.totalSeats,
      },
      now,
    );
    return this.toEventDto(updated, now);
  }

  /**
   * Soft-deletes an event and atomically cancels any CONFIRMED bookings for it.
   */
  async deleteEvent(id: string): Promise<{ cancelledBookingsCount: number }> {
    return this.eventRepository.softDeleteAndCancelBookings(id, this.clock.now());
  }

  /**
   * Atomically adds seats to an upcoming non-deleted event.
   */
  async addSeats(id: string, seats: number): Promise<EventDto> {
    const now = this.clock.now();
    const updated = await this.eventRepository.addSeatsAtomically(id, seats, now);
    return this.toEventDto(updated, now);
  }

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

  private toPaginatedDto(
    result: PaginatedEventRecords,
    page: number,
    pageSize: number,
    now: Date,
  ): PaginatedEventsDto {
    return {
      events: result.items.map((item) => this.toEventDto(item, now)),
      pagination: {
        page,
        pageSize,
        total: result.total,
        totalPages: result.total === 0 ? 0 : Math.ceil(result.total / pageSize),
      },
    };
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
