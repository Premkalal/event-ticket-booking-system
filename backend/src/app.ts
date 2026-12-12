import express, { Express } from 'express';
import { PrismaClient } from '@prisma/client';
import { Clock, SystemClock } from './domain/clock';
import { createHealthRouter } from './routes/health.routes';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';

export interface AppDependencies {
  prisma: PrismaClient;
  clock?: Clock;
  jwtSecret?: string;
  jwtExpiresIn?: string;
  corsOrigin?: string;
}

/**
 * Builds the Express application with injected infrastructure dependencies.
 */
export function createApp(deps: AppDependencies): Express {
  const app = express();
  // Clock is initialized for upcoming domain services.
  const _clock: Clock = deps.clock ?? new SystemClock();
  void _clock;

  app.use(express.json({ limit: '100kb' }));
  app.use('/api/health', createHealthRouter(deps.prisma));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
