import { ForbiddenError } from '../errors/AppError';
import type { AuthUser } from '../types/auth';

/** "Staff" now means admins. Technicians see only work assigned to them, through their own checks. */
export const isStaff = (user: AuthUser): boolean => user.role === 'ADMIN';

/** An id that matches nothing, used so a missing id can never turn into "no filter" (which would return everyone's data). */
export const NO_MATCH = '00000000-0000-0000-0000-000000000000';

/** Customers may only touch their own records; admins may touch any; technicians never through this check. */
export function assertCanAccessCustomer(user: AuthUser, ownerCustomerId: string): void {
  if (isStaff(user)) return;
  if (user.role === 'CUSTOMER' && user.customerId === ownerCustomerId) return;
  throw new ForbiddenError('This record belongs to another customer');
}
