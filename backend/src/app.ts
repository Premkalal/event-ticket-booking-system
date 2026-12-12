import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import { PrismaClient } from '@prisma/client';
import { logger } from './config/logger';
import { Clock, SystemClock } from './domain/clock';
import { PrismaUserRepository } from './repositories/user.repository';
import { PrismaEventRepository } from './repositories/event.repository';
import { PrismaBookingRepository } from './repositories/booking.repository';
import { AuthService } from './services/auth.service';
import { EventService } from './services/event.service';
import { BookingService } from './services/booking.service';
import { AuthController } from './controllers/auth.controller';
import { EventController } from './controllers/event.controller';
import { BookingController } from './controllers/booking.controller';
import { createHealthRouter } from './routes/health.routes';
import { createAuthRouter } from './routes/auth.routes';
import { createEventRouter } from './routes/event.routes';
import { createBookingRouter } from './routes/booking.routes';
import { createAuthMiddleware } from './middleware/auth.middleware';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';

export interface AppDependencies {
  prisma: PrismaClient;
  clock?: Clock;
  jwtSecret?: string;
  jwtExpiresIn?: string;
  corsOrigin?: string;
  enableRateLimit?: boolean;
  authRateLimitMax?: number;
}

/**
 * Builds the Express application with injected infrastructure dependencies.
 */
export function createApp(deps: AppDependencies): Express {
  const app = express();
  const clock: Clock = deps.clock ?? new SystemClock();

  const jwtSecret = deps.jwtSecret ?? process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error('JWT_SECRET is required to initialize the application');
  }
  const jwtExpiresIn = deps.jwtExpiresIn ?? process.env.JWT_EXPIRES_IN ?? '1d';
  const corsOrigin = deps.corsOrigin ?? process.env.CORS_ORIGIN ?? 'http://localhost:5173';
  const allowedOrigins = corsOrigin.split(',').map((o) => o.trim());

  const userRepository = new PrismaUserRepository(deps.prisma);
  const eventRepository = new PrismaEventRepository(deps.prisma);
  const bookingRepository = new PrismaBookingRepository(deps.prisma);

  const authService = new AuthService(userRepository, jwtSecret, jwtExpiresIn);
  const eventService = new EventService(eventRepository, clock);
  const bookingService = new BookingService(bookingRepository, clock);

  const authController = new AuthController(authService);
  const eventController = new EventController(eventService);
  const bookingController = new BookingController(bookingService);

  const authenticate = createAuthMiddleware(userRepository, jwtSecret);

  const shouldEnableRateLimit = deps.enableRateLimit ?? process.env.NODE_ENV !== 'test';
  const authRateLimiter = shouldEnableRateLimit
    ? rateLimit({
        windowMs: 15 * 60 * 1000,
        max: deps.authRateLimitMax ?? 30,
        standardHeaders: true,
        legacyHeaders: false,
        handler: (_req, res) => {
          res.status(429).json({
            error: {
              code: 'RATE_LIMIT_EXCEEDED',
              message: 'Too many authentication attempts, please try again later',
              details: [],
            },
          });
        },
      })
    : undefined;

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );
  if (process.env.NODE_ENV !== 'test') {
    app.use(pinoHttp({ logger }));
  }
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/health', createHealthRouter(deps.prisma));
  app.use('/api/auth', createAuthRouter(authController, authRateLimiter));
  app.use('/api/events', createEventRouter(eventController, bookingController, authenticate));
  app.use('/api/bookings', createBookingRouter(bookingController, authenticate));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
