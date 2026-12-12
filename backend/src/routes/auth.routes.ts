import { RequestHandler, Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * Registers `/api/auth/*` routes with optional rate limiting middleware.
 */
export function createAuthRouter(
  controller: AuthController,
  rateLimiter?: RequestHandler,
): Router {
  const router = Router();
  if (rateLimiter) {
    router.use(rateLimiter);
  }
  router.post('/register', asyncHandler(controller.register));
  router.post('/login', asyncHandler(controller.login));
  return router;
}
