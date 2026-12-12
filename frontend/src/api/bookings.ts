import { apiRequest } from './client';
import { BookingItem, PaginatedBookingsResponse } from './types';

export function bookEventTickets(
  eventId: string,
  tickets: number,
): Promise<{ booking: BookingItem }> {
  return apiRequest<{ booking: BookingItem }>(`/events/${eventId}/book`, {
    method: 'POST',
    body: { tickets },
  });
}

export function getMyBookings(params: {
  page?: number;
  pageSize?: number;
} = {}): Promise<PaginatedBookingsResponse> {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  const query = qs.toString();
  return apiRequest<PaginatedBookingsResponse>(`/bookings/me${query ? `?${query}` : ''}`);
}

export function cancelBooking(bookingId: string): Promise<{ booking: BookingItem }> {
  return apiRequest<{ booking: BookingItem }>(`/bookings/${bookingId}/cancel`, {
    method: 'POST',
  });
}
