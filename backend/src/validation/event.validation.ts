import { EventCategory } from '@prisma/client';
import { z } from 'zod';

export const EVENT_CODE_REGEX = /^[A-Z0-9-]{3,20}$/;
export const MAX_EVENT_SEATS = 100_000;

const categoryValues = ['CONCERT', 'CONFERENCE', 'SPORTS', 'THEATRE', 'OTHER'] as const;

export const categorySchema = z.preprocess(
  (val) => (typeof val === 'string' ? val.trim().toUpperCase() : val),
  z.enum(categoryValues, {
    errorMap: () => ({
      message: `Category must be one of: ${categoryValues.join(', ')}`,
    }),
  }),
) as z.ZodType<EventCategory>;

export const createEventSchema = z.object({
  eventCode: z
    .string({ required_error: 'eventCode is required' })
    .trim()
    .toUpperCase()
    .regex(EVENT_CODE_REGEX, 'eventCode must be 3-20 characters of A-Z, 0-9, or hyphen'),
  name: z
    .string({ required_error: 'name is required' })
    .trim()
    .min(2, 'name must be at least 2 characters')
    .max(150, 'name must be at most 150 characters'),
  venue: z
    .string({ required_error: 'venue is required' })
    .trim()
    .min(2, 'venue must be at least 2 characters')
    .max(150, 'venue must be at most 150 characters'),
  category: categorySchema,
  startsAt: z
    .string({ required_error: 'startsAt is required' })
    .datetime({ offset: true, message: 'startsAt must be a valid ISO-8601 UTC timestamp' })
    .transform((val) => new Date(val)),
  ticketPrice: z
    .number({ required_error: 'ticketPrice is required', invalid_type_error: 'ticketPrice must be an integer' })
    .int('ticketPrice must be an integer in minor units')
    .min(0, 'ticketPrice cannot be negative')
    .max(100_000_000, 'ticketPrice exceeds maximum limit'),
  totalSeats: z
    .number({ required_error: 'totalSeats is required', invalid_type_error: 'totalSeats must be an integer' })
    .int('totalSeats must be a whole number')
    .min(1, 'totalSeats must be at least 1')
    .max(MAX_EVENT_SEATS, `totalSeats cannot exceed ${MAX_EVENT_SEATS}`),
});

export type CreateEventInput = z.infer<typeof createEventSchema>;
