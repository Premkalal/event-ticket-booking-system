import { apiRequest } from './client';
import { EventCategory, EventItem, PaginatedEventsResponse } from './types';

export interface SearchEventsParams {
  name?: string;
  venue?: string;
  category?: EventCategory | '';
  dateFrom?: string;
  dateTo?: string;
  minPrice?: number;
  maxPrice?: number;
  page?: number;
  pageSize?: number;
}

export interface CreateEventPayload {
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAt: string;
  ticketPrice: number;
  totalSeats: number;
}

export type UpdateEventPayload = Partial<CreateEventPayload>;

export function listEvents(params: {
  page?: number;
  pageSize?: number;
  includePast?: boolean;
} = {}): Promise<PaginatedEventsResponse> {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params.includePast) qs.set('includePast', 'true');
  const query = qs.toString();
  return apiRequest<PaginatedEventsResponse>(`/events${query ? `?${query}` : ''}`);
}

export function searchEvents(params: SearchEventsParams): Promise<PaginatedEventsResponse> {
  const qs = new URLSearchParams();
  if (params.name?.trim()) qs.set('name', params.name.trim());
  if (params.venue?.trim()) qs.set('venue', params.venue.trim());
  if (params.category) qs.set('category', params.category);
  if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params.dateTo) qs.set('dateTo', params.dateTo);
  if (params.minPrice !== undefined) qs.set('minPrice', String(params.minPrice));
  if (params.maxPrice !== undefined) qs.set('maxPrice', String(params.maxPrice));
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  const query = qs.toString();
  return apiRequest<PaginatedEventsResponse>(`/events/search${query ? `?${query}` : ''}`);
}

export function createEvent(payload: CreateEventPayload): Promise<{ event: EventItem }> {
  return apiRequest<{ event: EventItem }>('/events', {
    method: 'POST',
    body: payload,
  });
}

export function updateEvent(
  id: string,
  payload: UpdateEventPayload,
): Promise<{ event: EventItem }> {
  return apiRequest<{ event: EventItem }>(`/events/${id}`, {
    method: 'PUT',
    body: payload,
  });
}

export function deleteEvent(id: string): Promise<{ message: string; cancelledBookingsCount: number }> {
  return apiRequest<{ message: string; cancelledBookingsCount: number }>(`/events/${id}`, {
    method: 'DELETE',
  });
}

export function addEventSeats(id: string, seats: number): Promise<{ event: EventItem }> {
  return apiRequest<{ event: EventItem }>(`/events/${id}/add-seats`, {
    method: 'POST',
    body: { seats },
  });
}
