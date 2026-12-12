import { RequestHandler, Router } from 'express';
import { EventController } from '../controllers/event.controller';
import { requireRole } from '../middleware/auth.middleware';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * Registers protected `/api/events` routes.
 */
export function createEventRouter(
  controller: EventController,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  router.use(authenticate);

  router.post('/', requireRole('ADMIN'), asyncHandler(controller.create));
  return router;
}
