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

export const uuidParamSchema = z.object({
  id: z.string().uuid('Invalid event ID format'),
});

const paginationFields = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
};

export const listEventsQuerySchema = z.object({
  ...paginationFields,
  includePast: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const searchEventsQuerySchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    venue: z.string().trim().min(1).max(150).optional(),
    category: categorySchema.optional(),
    dateFrom: z
      .string()
      .datetime({ offset: true, message: 'dateFrom must be a valid ISO-8601 UTC timestamp' })
      .transform((v) => new Date(v))
      .optional(),
    dateTo: z
      .string()
      .datetime({ offset: true, message: 'dateTo must be a valid ISO-8601 UTC timestamp' })
      .transform((v) => new Date(v))
      .optional(),
    minPrice: z.coerce
      .number({ invalid_type_error: 'minPrice must be an integer' })
      .int('minPrice must be an integer')
      .min(0, 'minPrice cannot be negative')
      .optional(),
    maxPrice: z.coerce
      .number({ invalid_type_error: 'maxPrice must be an integer' })
      .int('maxPrice must be an integer')
      .min(0, 'maxPrice cannot be negative')
      .optional(),
    ...paginationFields,
  })
  .superRefine((data, ctx) => {
    if (data.dateFrom && data.dateTo && data.dateFrom.getTime() > data.dateTo.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dateFrom'],
        message: 'dateFrom must be before or equal to dateTo',
      });
    }
    if (data.minPrice !== undefined && data.maxPrice !== undefined && data.minPrice > data.maxPrice) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minPrice'],
        message: 'minPrice must be less than or equal to maxPrice',
      });
    }
  });

export type ListEventsQuery = z.infer<typeof listEventsQuerySchema>;
export type SearchEventsQuery = z.infer<typeof searchEventsQuerySchema>;

export const updateEventSchema = createEventSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const addSeatsSchema = z.object({
  seats: z
    .number({ required_error: 'seats is required', invalid_type_error: 'seats must be an integer' })
    .int('seats must be a whole number')
    .min(1, 'seats must be at least 1')
    .max(MAX_EVENT_SEATS, `seats cannot exceed ${MAX_EVENT_SEATS}`),
});

export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type AddSeatsInput = z.infer<typeof addSeatsSchema>;
