import type { PrismaClient } from '@prisma/client';

/** Only what customers may see, plus what is needed to work out free times. */
const PUBLIC = {
  id: true, name: true, skills: true, languages: true, specializations: true, experienceYears: true, bio: true, status: true,
  shiftStartMin: true, shiftEndMin: true, photoKey: true, leaveFrom: true, leaveUntil: true,
} as const;

export interface NewCheckup {
  customerId: string; vehicleId: string; text: string; language: string; fault: string; severity: string; minutes: number; explanation: string;
}

export interface NewRating { appointmentId: string; technicianId: string; customerId: string; stars: number; comment?: string }

/** Database access for the technician directory, direct check-up bookings and ratings. */
export class TechnicianDirectoryRepository {
  constructor(private readonly db: PrismaClient) {}

  primaryDealershipId() {
    return this.db.dealership.findFirst({ where: { isPrimary: true }, select: { id: true } }).then((d) => d?.id ?? null);
  }

  /** Only people with a login: a booking must be checked by the technician who holds it. */
  technicians(dealershipId: string) {
    return this.db.technician.findMany({ where: { dealershipId, userId: { not: null } }, select: PUBLIC, orderBy: { name: 'asc' } });
  }

  technician(id: string, dealershipId: string) {
    return this.db.technician.findFirst({ where: { id, dealershipId, userId: { not: null } }, select: PUBLIC });
  }

  skills() {
    return this.db.skill.findMany({ where: { active: true } });
  }

  ratingSummary() {
    return this.db.technicianRating.groupBy({ by: ['technicianId'], _avg: { stars: true }, _count: { _all: true } });
  }

  reviews(technicianId: string) {
    return this.db.technicianRating.findMany({ where: { technicianId }, orderBy: { createdAt: 'desc' }, take: 10, select: { stars: true, comment: true, createdAt: true } });
  }

  /** All of them, so an old visit still gets its name in the customer's language. */
  serviceTypes() {
    return this.db.serviceType.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, description: true, skill: true, active: true, durationMin: true, priceFromInr: true, translations: true },
    });
  }

  /** One customer's finished visits with one technician, newest first. */
  visitsWith(customerId: string, technicianId: string) {
    return this.db.appointment.findMany({
      where: { customerId, technicianId, status: 'COMPLETED' }, orderBy: { slotStart: 'desc' }, take: 20,
      select: {
        id: true, serviceType: true, slotStart: true, vehicle: { select: { make: true, model: true, registrationNo: true } },
        rating: { select: { stars: true, comment: true } }, invoice: { select: { totalInr: true } },
      },
    });
  }

  bays(dealershipId: string) {
    return this.db.serviceBay.findMany({ where: { dealershipId }, select: { id: true, status: true, maintenanceFrom: true, maintenanceUntil: true } });
  }

  /** Visits that hold a technician and a bay between two moments. */
  busy(dealershipId: string, from: Date, to: Date) {
    return this.db.appointment.findMany({
      where: { dealershipId, status: { notIn: ['CANCELLED', 'COMPLETED'] }, slotStart: { lt: to }, slotEnd: { gt: from } },
      select: { slotStart: true, slotEnd: true, technicianId: true, bayId: true },
    });
  }

  checkupService(fault: string) {
    return this.db.serviceType.findFirst({ where: { fault }, orderBy: [{ active: 'desc' }, { sortOrder: 'asc' }], select: { durationMin: true, severity: true } });
  }

  vehicle(id: string) {
    return this.db.vehicle.findUnique({ where: { id }, select: { id: true, customerId: true } });
  }

  /** A problem the customer typed themselves, to be looked at: no cause named and no price. */
  async createCheckup(c: NewCheckup) {
    const complaint = await this.db.complaint.create({
      data: {
        customerId: c.customerId, vehicleId: c.vehicleId, text: c.text, language: c.language, state: 'READY', category: 'FAULT',
        diagnosis: {
          create: {
            fault: c.fault, severity: c.severity, confidence: 0, estimatedMinutes: c.minutes, estimatedCostInr: 0, explanation: c.explanation,
            confidenceBreakdown: { classProbability: 0, retrievalAgreement: 0, partFit: 0, raw: 0, calibrated: 0 },
          },
        },
      },
      select: { id: true, diagnosis: { select: { id: true } } },
    });
    return { complaintId: complaint.id, diagnosisId: complaint.diagnosis!.id };
  }

  /** Only while nothing was booked from it: a booking keeps its problem even if a later step failed. */
  deleteComplaint(id: string) {
    return this.db.complaint.deleteMany({ where: { id, OR: [{ diagnosis: { is: null } }, { diagnosis: { appointment: { is: null } } }] } });
  }

  appointmentForRating(id: string) {
    return this.db.appointment.findUnique({ where: { id }, select: { id: true, customerId: true, technicianId: true, status: true, rating: { select: { id: true } } } });
  }

  createRating(data: NewRating) {
    return this.db.technicianRating.create({ data, select: { stars: true, comment: true } });
  }

  setPhoto(technicianId: string, photoKey: string) {
    return this.db.technician.update({ where: { id: technicianId }, data: { photoKey }, select: { id: true } });
  }
}
