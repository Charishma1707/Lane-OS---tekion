import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { UnauthorizedError } from '../errors/AppError';
import type { AuthUser } from '../types/auth';

/** A signed session token for this user. */
export function signToken(user: AuthUser): string {
  const options: SignOptions = { expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'] };
  return jwt.sign(user, env.JWT_SECRET, options);
}

/** The user in a valid token; throws UnauthorizedError for an invalid or expired one. */
export function verifyToken(token: string): AuthUser {
  try {
    const { id, role, customerId, technicianId, dealershipId } = jwt.verify(token, env.JWT_SECRET) as AuthUser;
    return { id, role, customerId, technicianId, dealershipId };
  } catch {
    throw new UnauthorizedError('Invalid or expired token');
  }
}
