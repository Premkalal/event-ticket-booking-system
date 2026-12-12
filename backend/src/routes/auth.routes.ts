import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * Registers `/api/auth/*` routes.
 */
export function createAuthRouter(controller: AuthController): Router {
  const router = Router();
  router.post('/register', asyncHandler(controller.register));
  router.post('/login', asyncHandler(controller.login));
  return router;
}
