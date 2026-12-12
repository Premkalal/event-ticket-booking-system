import { RequestHandler, Router } from 'express';
import { EventController } from '../controllers/event.controller';
import { BookingController } from '../controllers/booking.controller';
import { requireRole } from '../middleware/auth.middleware';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * Registers protected `/api/events` routes.
 * Note: `/search` MUST remain registered before `/:id` so Express does not capture "search" as an id.
 */
export function createEventRouter(
  controller: EventController,
  bookingController: BookingController,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  router.use(authenticate);

  router.get('/search', asyncHandler(controller.search));
  router.get('/', asyncHandler(controller.list));
  router.get('/:id', asyncHandler(controller.getById));

  router.post('/:id/book', asyncHandler(bookingController.book));

  router.post('/', requireRole('ADMIN'), asyncHandler(controller.create));
  router.put('/:id', requireRole('ADMIN'), asyncHandler(controller.update));
  router.delete('/:id', requireRole('ADMIN'), asyncHandler(controller.remove));
  router.post('/:id/add-seats', requireRole('ADMIN'), asyncHandler(controller.addSeats));

  return router;
}
