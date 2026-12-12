import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { createHealthController } from '../controllers/health.controller';

/**
 * Registers health check routes under `/api/health`.
 */
export function createHealthRouter(prisma: PrismaClient): Router {
  const router = Router();
  router.get('/', createHealthController(prisma));
  return router;
}
