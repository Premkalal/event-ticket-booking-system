import { RequestHandler, Router } from 'express';
import { BookingController } from '../controllers/booking.controller';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * Registers protected `/api/bookings` routes.
 */
export function createBookingRouter(
  controller: BookingController,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  router.use(authenticate);

  router.get('/me', asyncHandler(controller.myBookings));

  return router;
}
