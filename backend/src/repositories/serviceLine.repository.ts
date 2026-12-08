import type { Prisma, PrismaClient } from '@prisma/client';

const USER = { select: { id: true, name: true, email: true, language: true } } as const;

/** Database access for the services in a visit and the list customers choose them from. */
export class ServiceLineRepository {
  constructor(private readonly db: PrismaClient) {}

  /** Everything customers can book, in the admin's order. */
  catalogue() {
    return this.db.serviceType.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  }

  vehicle(id: string) {
    return this.db.vehicle.findUnique({ where: { id }, select: { id: true, customerId: true, make: true, model: true } });
  }

  diagnosis(id: string) {
    return this.db.diagnosis.findUnique({ where: { id }, select: { id: true, fault: true, complaint: { select: { customerId: true, vehicleId: true } } } });
  }

  serviceByFault(fault: string) {
    return this.db.serviceType.findFirst({ where: { fault }, orderBy: [{ active: 'desc' }, { sortOrder: 'asc' }], select: { id: true } });
  }

  /** Services already due on this car, from its open service reminders. */
  async dueServiceIds(vehicleId: string) {
    const rows = await this.db.serviceReminder.findMany({ where: { vehicleId, status: { in: ['DUE', 'SENT'] } }, select: { rule: { select: { serviceTypeId: true } } } });
    return rows.map((r) => r.rule.serviceTypeId);
  }

  /** A request for services the customer chose, so the normal booking can take it. Nothing is guessed. */
  async createServiceRequest(c: { customerId: string; vehicleId: string; text: string; fault: string; severity: string; minutes: number; priceInr: number }) {
    const complaint = await this.db.complaint.create({
      data: {
        customerId: c.customerId, vehicleId: c.vehicleId, text: c.text, language: 'en', state: 'READY', category: 'ROUTINE',
        diagnosis: {
          create: {
            fault: c.fault, severity: c.severity, confidence: 1, estimatedMinutes: c.minutes, estimatedCostInr: c.priceInr,
            explanation: 'Chosen by the customer from the services list.',
            confidenceBreakdown: { classProbability: 1, retrievalAgreement: 1, partFit: 1, raw: 1, calibrated: 1 },
          },
        },
      },
      select: { id: true, diagnosis: { select: { id: true } } },
    });
    return { complaintId: complaint.id, diagnosisId: complaint.diagnosis!.id };
  }

  /** Only while nothing was booked from it. */
  deleteComplaint(id: string) {
    return this.db.complaint.deleteMany({ where: { id, OR: [{ diagnosis: { is: null } }, { diagnosis: { appointment: { is: null } } }] } });
  }

  job(appointmentId: string) {
    return this.db.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true, status: true, serviceType: true, customerId: true, technicianId: true, diagnosisId: true, slotStart: true, slotEnd: true, eta: true,
        vehicle: { select: { make: true, model: true, registrationNo: true } },
        diagnosis: { select: { estimatedMinutes: true, estimatedCostInr: true } },
        customer: { select: { user: USER } },
        technician: { select: { name: true, user: USER } },
        services: { orderBy: { createdAt: 'asc' }, include: { serviceType: { select: { translations: true } } } },
      },
    });
  }

  service(id: string) {
    return this.db.serviceType.findFirst({ where: { id, active: true } });
  }

  add(data: Prisma.AppointmentServiceUncheckedCreateInput) {
    return this.db.appointmentService.create({ data, select: { id: true } });
  }

  /** Changes it only while it is waiting, so two answers cannot both count. */
  answer(id: string, appointmentId: string, data: { approval: string; answeredAt: Date }) {
    return this.db.appointmentService.updateMany({ where: { id, appointmentId, approval: 'PENDING' }, data }).then((r) => r.count);
  }

  /** Time and price of the visit grow with an accepted service. */
  addToEstimate(diagnosisId: string, minutes: number, priceInr: number) {
    return this.db.diagnosis.update({ where: { id: diagnosisId }, data: { estimatedMinutes: { increment: minutes }, estimatedCostInr: { increment: priceInr } } });
  }

  /** A visit already under way simply finishes later. */
  extendVisit(appointmentId: string, slotEnd: Date) {
    return this.db.appointment.update({ where: { id: appointmentId }, data: { slotEnd, eta: slotEnd }, select: { id: true } });
  }

  admins() {
    return this.db.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true, name: true, email: true, language: true } });
  }
}
