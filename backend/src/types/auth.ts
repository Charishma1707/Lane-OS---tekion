import type { Role } from '@prisma/client';

/** What we trust about the caller after verifying the JWT. */
export interface AuthUser {
  id: string;
  role: Role;
  customerId?: string;
  technicianId?: string;
  dealershipId?: string;
}
