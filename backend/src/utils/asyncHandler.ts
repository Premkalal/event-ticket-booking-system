import { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Wraps an async Express route handler so rejected promises are forwarded to `errorHandler`.
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
