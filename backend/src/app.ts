import express, { Express } from 'express';
import { PrismaClient } from '@prisma/client';
import { createHealthRouter } from './routes/health.routes';

export interface AppDependencies {
  prisma: PrismaClient;
}

/**
 * Builds the Express application with injected infrastructure dependencies.
 */
export function createApp(deps: AppDependencies): Express {
  const app = express();
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/health', createHealthRouter(deps.prisma));
  return app;
}
