/** Shapes shared by the seed modules: the rows created so far (SeedContext) and the planned appointments. */
import type { AppointmentStatus, PrismaClient } from '@prisma/client';

export interface SeedPart {
  id: string;
  sku: string;
  model: string; // vehicle model this part fits
  partCode: string;
  category: string;
  priceInr: number;
  safetyCritical: boolean;
}

export interface SeedTechnician {
  id: string;
  name: string;
  skills: string[];
}

export interface SeedVehicle {
  id: string;
  customerId: string;
  make: string;
  model: string;
}

export interface SeedAppointment {
  id: string;
  customerId: string;
  vehicleId: string;
  status: AppointmentStatus;
  serviceType: string;
  fault: string;
  slotStart: Date;
  slotEnd: Date;
  technicianId: string | null;
  bayId: string | null;
  isToday: boolean;
  isDemo: boolean;
}

/**
 * Mutable bag that each seed module reads from and adds to.
 * Modules run in a fixed order (see index.ts) so earlier output is always available.
 */
export interface SeedContext {
  prisma: PrismaClient;
  passwordHash: string;
  primaryDealershipId: string;
  sisterDealershipIds: string[];
  advisorUserIds: string[];
  customers: { id: string; userId: string; email: string }[];
  demoCustomerId: string;
  vehicles: SeedVehicle[];
  technicians: SeedTechnician[];
  bays: { id: string; code: string; kind: string }[];
  parts: SeedPart[];
  supplierIds: string[];
  appointments: SeedAppointment[];
}
