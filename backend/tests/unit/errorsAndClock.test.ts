import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../src/errors/AppError';
import { errorHandler, notFoundHandler } from '../../src/middleware/errorHandler';
import { asyncHandler } from '../../src/utils/asyncHandler';
import { FixedClock, SystemClock } from '../../src/domain/clock';

describe('AppError, errorHandler, asyncHandler, and Clock', () => {
  describe('AppError hierarchy', () => {
    it('should construct typed errors with status codes, error codes, and optional details', () => {
      const validation = new ValidationError('Invalid input', [{ field: 'email', message: 'Bad' }]);
      const unauthorized = new UnauthorizedError('Missing token');
      const forbidden = new ForbiddenError('Admin only');
      const notFound = new NotFoundError('Event not found');
      const conflict = new ConflictError('Only 3 seats left', 'SEATS_UNAVAILABLE');

      expect(validation).toBeInstanceOf(AppError);
      expect(validation.statusCode).toBe(400);
      expect(validation.code).toBe('VALIDATION_ERROR');
      expect(validation.details).toEqual([{ field: 'email', message: 'Bad' }]);

      expect(unauthorized.statusCode).toBe(401);
      expect(unauthorized.code).toBe('UNAUTHORIZED');

      expect(forbidden.statusCode).toBe(403);
      expect(forbidden.code).toBe('FORBIDDEN');

      expect(notFound.statusCode).toBe(404);
      expect(notFound.code).toBe('NOT_FOUND');

      expect(conflict.statusCode).toBe(409);
      expect(conflict.code).toBe('SEATS_UNAVAILABLE');
    });
  });

  describe('errorHandler and asyncHandler', () => {
    function buildTestApp() {
      const app = express();
      app.get(
        '/conflict',
        asyncHandler(async () => {
          throw new ConflictError('Only 3 seats left', 'SEATS_UNAVAILABLE');
        }),
      );
      app.get(
        '/zod',
        asyncHandler(async () => {
          z.object({ tickets: z.number().int().min(1) }).parse({ tickets: 0 });
        }),
      );
      app.get(
        '/crash',
        asyncHandler(async () => {
          throw new Error('Sensitive database connection string leaked');
        }),
      );
      app.use(notFoundHandler);
      app.use(errorHandler);
      return app;
    }

    it('should serialize AppError into consistent JSON error envelope', async () => {
      const res = await request(buildTestApp()).get('/conflict');

      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        error: {
          code: 'SEATS_UNAVAILABLE',
          message: 'Only 3 seats left',
          details: [],
        },
      });
    });

    it('should map ZodError to 400 VALIDATION_ERROR with field details', async () => {
      const res = await request(buildTestApp()).get('/zod');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(Array.isArray(res.body.error.details)).toBe(true);
      expect(res.body.error.details.length).toBeGreaterThan(0);
    });

    it('should return generic 500 error without leaking internal message or stack trace', async () => {
      const res = await request(buildTestApp()).get('/crash');

      expect(res.status).toBe(500);
      expect(res.body).toEqual({
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected error occurred',
          details: [],
        },
      });
      expect(JSON.stringify(res.body)).not.toContain('Sensitive database');
    });

    it('should return 404 JSON error for unmatched routes', async () => {
      const res = await request(buildTestApp()).get('/unknown-route');

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('Clock', () => {
    it('should return deterministic UTC Date from FixedClock and current UTC Date from SystemClock', () => {
      const fixedIso = '2026-06-01T12:00:00.000Z';
      const fixed = new FixedClock(new Date(fixedIso));
      expect(fixed.now().toISOString()).toBe(fixedIso);

      fixed.advanceByMs(5000);
      expect(fixed.now().toISOString()).toBe('2026-06-01T12:00:05.000Z');

      const sys = new SystemClock();
      expect(sys.now()).toBeInstanceOf(Date);
    });
  });
});
