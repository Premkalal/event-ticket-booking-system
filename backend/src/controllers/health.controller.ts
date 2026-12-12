import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

/**
 * Checks application liveness and verifies live PostgreSQL connectivity.
 */
export function createHealthController(prisma: PrismaClient) {
  return async (_req: Request, res: Response): Promise<void> => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.status(200).json({ status: 'ok', database: 'connected' });
    } catch {
      res.status(503).json({ status: 'error', database: 'disconnected' });
    }
  };
}
