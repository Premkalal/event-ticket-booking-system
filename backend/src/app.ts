import express, { Express } from 'express';
import { PrismaClient } from '@prisma/client';
import { Clock, SystemClock } from './domain/clock';
import { PrismaUserRepository } from './repositories/user.repository';
import { AuthService } from './services/auth.service';
import { AuthController } from './controllers/auth.controller';
import { createHealthRouter } from './routes/health.routes';
import { createAuthRouter } from './routes/auth.routes';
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
  const _clock: Clock = deps.clock ?? new SystemClock();
  void _clock;

  const jwtSecret = deps.jwtSecret ?? process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error('JWT_SECRET is required to initialize the application');
  }
  const jwtExpiresIn = deps.jwtExpiresIn ?? process.env.JWT_EXPIRES_IN ?? '1d';

  const userRepository = new PrismaUserRepository(deps.prisma);
  const authService = new AuthService(userRepository, jwtSecret, jwtExpiresIn);
  const authController = new AuthController(authService);

  app.use(express.json({ limit: '100kb' }));
  app.use('/api/health', createHealthRouter(deps.prisma));
  app.use('/api/auth', createAuthRouter(authController));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
