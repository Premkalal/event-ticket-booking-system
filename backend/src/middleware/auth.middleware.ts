import { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt, { TokenExpiredError } from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { ForbiddenError, UnauthorizedError } from '../errors/AppError';
import { IUserRepository } from '../repositories/user.repository';

interface JwtPayload {
  sub?: string;
}

/**
 * Verifies the Bearer JWT, checks that the user still exists in the database,
 * and attaches the current user profile and role to `req.user`.
 */
export function createAuthMiddleware(
  userRepository: IUserRepository,
  jwtSecret: string,
): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedError('Missing or malformed Authorization header', 'UNAUTHORIZED');
      }

      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        throw new UnauthorizedError('Missing Bearer token', 'UNAUTHORIZED');
      }

      let payload: JwtPayload;
      try {
        payload = jwt.verify(token, jwtSecret) as JwtPayload;
      } catch (err) {
        if (err instanceof TokenExpiredError) {
          throw new UnauthorizedError('Token has expired', 'TOKEN_EXPIRED');
        }
        throw new UnauthorizedError('Invalid authentication token', 'INVALID_TOKEN');
      }

      if (!payload.sub) {
        throw new UnauthorizedError('Invalid token payload', 'INVALID_TOKEN');
      }

      const user = await userRepository.findById(payload.sub);
      if (!user) {
        throw new UnauthorizedError('User account no longer exists', 'UNAUTHORIZED');
      }

      req.user = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Restricts route access to authenticated users holding one of the allowed roles.
 */
export function requireRole(...allowedRoles: UserRole[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new ForbiddenError('Insufficient permissions for this resource', 'FORBIDDEN'));
      return;
    }
    next();
  };
}
