import type { AppointmentStatus, BayStatus, PrismaClient, TechnicianStatus } from '@prisma/client';

/** Technicians and service bays: the physical resources the scheduler allocates. */
export class ResourceRepository {
  constructor(private readonly db: PrismaClient) {}

  listTechnicians(dealershipId: string, range: { start: Date; end: Date }) {
    return this.db.technician.findMany({
      where: { dealershipId },
      orderBy: { name: 'asc' },
      omit: { photoKey: true }, // the browser never gets a storage key
      include: {
        user: { select: { id: true, email: true, status: true, phone: true } }, // login account: status INVITED until they set a password
        appointments: {
          where: { slotStart: { gte: range.start, lt: range.end }, status: { notIn: ['CANCELLED', 'COMPLETED'] } },
          select: { id: true, status: true, serviceType: true, slotStart: true, slotEnd: true },
          orderBy: { slotStart: 'asc' },
        },
      },
    });
  }

  findTechnician(id: string) {
    return this.db.technician.findUnique({ where: { id } });
  }

  updateTechnician(id: string, data: { status?: TechnicianStatus; skills?: string[]; leaveFrom?: Date | null; leaveUntil?: Date | null }) {
    return this.db.technician.update({ where: { id }, data, omit: { photoKey: true } });
  }

  /** `hidden` defaults to what the live board leaves out; a chosen day also shows finished jobs. */
  listBays(dealershipId: string, range: { start: Date; end: Date }, hidden: AppointmentStatus[] = ['CANCELLED', 'COMPLETED']) {
    return this.db.serviceBay.findMany({
      where: { dealershipId },
      orderBy: { code: 'asc' },
      include: {
        appointments: {
          where: { slotStart: { gte: range.start, lt: range.end }, status: { notIn: hidden } },
          select: {
            id: true, status: true, serviceType: true, slotStart: true, slotEnd: true,
            vehicle: { select: { make: true, model: true } },
            technician: { select: { id: true, name: true } }, // who does the work in this bay
          },
          orderBy: { slotStart: 'asc' },
        },
      },
    });
  }

  /** Every booking in the range that was not cancelled, including those still waiting for a bay. */
  jobSlots(dealershipId: string, range: { start: Date; end: Date }) {
    return this.db.appointment.findMany({
      where: { dealershipId, status: { not: 'CANCELLED' }, slotStart: { gte: range.start, lt: range.end } },
      select: { slotStart: true, source: true, status: true },
    });
  }

  findBay(id: string) {
    return this.db.serviceBay.findUnique({ where: { id } });
  }

  updateBay(id: string, data: { status?: BayStatus; maintenanceFrom?: Date | null; maintenanceUntil?: Date | null }) {
    return this.db.serviceBay.update({ where: { id }, data });
  }

  /** Visits held by a technician or bay between two moments that have not started: the ones leave or maintenance moves. */
  upcomingJobs(where: { technicianId: string } | { bayId: string }, from: Date, to: Date) {
    return this.db.appointment.findMany({
      where: { ...where, slotStart: { gte: from, lt: to }, status: { in: ['PENDING', 'CONFIRMED', 'DELAYED'] } },
      select: { id: true, slotStart: true }, orderBy: { slotStart: 'asc' },
    });
  }

  technicianCounts(dealershipId: string) {
    return this.db.technician.groupBy({ by: ['status'], where: { dealershipId }, _count: { _all: true } });
  }

  /** Every visit with a technician in a time range, finished ones included: the time actually booked. */
  bookedJobs(dealershipId: string, range: { start: Date; end: Date }) {
    return this.db.appointment.findMany({
      where: { dealershipId, technicianId: { not: null }, slotStart: { gte: range.start, lt: range.end }, status: { not: 'CANCELLED' } },
      select: { technicianId: true, bayId: true, slotStart: true, slotEnd: true },
    });
  }

  shifts(dealershipId: string) {
    return this.db.technician.findMany({ where: { dealershipId }, select: { id: true, status: true, shiftStartMin: true, shiftEndMin: true, leaveFrom: true, leaveUntil: true } });
  }

  bayCounts(dealershipId: string) {
    return this.db.serviceBay.groupBy({ by: ['status'], where: { dealershipId }, _count: { _all: true } });
  }
}
