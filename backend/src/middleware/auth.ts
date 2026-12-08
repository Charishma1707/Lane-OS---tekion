import type { Role } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../errors/AppError';
import { verifyToken } from '../utils/jwt';

/** All a developer account may reach: its own sign-in and the read-only developer view. Everything else is refused. */
const DEVELOPER_PATHS = /^\/api\/v1\/(developer|auth)(\/|$)/;

/** Requires a valid Bearer token and attaches the caller to `req.user`. */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(new UnauthorizedError());
  try {
    req.user = verifyToken(header.slice('Bearer '.length));
    if (req.user.role === 'DEVELOPER' && !DEVELOPER_PATHS.test(req.originalUrl.split('?')[0])) return next(new ForbiddenError());
    next();
  } catch (error) {
    next(error);
  }
}

/** Allows only the listed roles. Always mount after `authenticate`. */
export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(new UnauthorizedError());
    if (!roles.includes(req.user.role)) return next(new ForbiddenError());
    next();
  };
