import type { Request } from 'express';
import { ForbiddenError, UnauthorizedError } from '../errors/AppError';
import type { AuthUser } from '../types/auth';

/** `req.user` is set by `authenticate`; this narrows the type and fails loudly if a route forgot it. */
export function currentUser(req: Request): AuthUser {
  if (!req.user) throw new UnauthorizedError();
  return req.user;
}

/** The caller's dealership; refused when the account is not linked to one. */
export function staffDealershipId(req: Request): string {
  const id = currentUser(req).dealershipId;
  if (!id) throw new ForbiddenError('Your account is not linked to a dealership');
  return id;
}

/** Express 5 types path params as string | string[]; ours are always single strings. */
export const paramId = (req: Request): string => String(req.params.id);
