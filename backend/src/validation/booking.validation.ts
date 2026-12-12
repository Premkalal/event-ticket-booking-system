import { z } from 'zod';
import { MAX_EVENT_SEATS } from './event.validation';

export const bookTicketsBodySchema = z.object({
  tickets: z
    .number({
      required_error: 'tickets is required',
      invalid_type_error: 'tickets must be a whole number',
    })
    .int('tickets must be a whole number')
    .min(1, 'tickets must be at least 1')
    .max(MAX_EVENT_SEATS, `tickets cannot exceed ${MAX_EVENT_SEATS}`),
});

export const bookingIdParamSchema = z.object({
  id: z.string().uuid('Invalid booking ID format'),
});

export const myBookingsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
});
