import type { Prisma, PrismaClient, RepairStage } from '@prisma/client';

const JOB_LIST_INCLUDE = {
  customer: { include: { user: { select: { name: true, language: true } } } },
  vehicle: { select: { id: true, make: true, model: true, year: true, registrationNo: true } },
  diagnosis: { select: { fault: true, severity: true, confidence: true, estimatedMinutes: true } },
  repair: { select: { stage: true, updatedAt: true } },
  bay: { select: { id: true, code: true } },
} satisfies Prisma.AppointmentInclude;

const JOB_DETAIL_INCLUDE = {
  customer: { include: { user: { select: { id: true, name: true, email: true, phone: true, language: true } } } },
  vehicle: true,
  bay: { select: { id: true, code: true, kind: true } },
  diagnosis: { include: { parts: { include: { part: true } }, complaint: { include: { images: true } } } },
  repair: { include: { events: { orderBy: { createdAt: 'asc' } }, images: { orderBy: { createdAt: 'desc' } }, notes: { orderBy: { createdAt: 'desc' } } } },
  partRequests: { orderBy: { createdAt: 'desc' }, include: { reservation: { include: { warehouse: { select: { name: true } } } } } },
} satisfies Prisma.AppointmentInclude;

/** Everything a technician reads or writes: their profile, their jobs, notes and part requests. */
export class TechnicianRepository {
  constructor(private readonly db: PrismaClient) {}

  profile(technicianId: string) {
    return this.db.technician.findUnique({ where: { id: technicianId }, include: { user: { select: { id: true, name: true, email: true, phone: true, language: true } } } });
  }

  updateProfile(technicianId: string, data: Prisma.TechnicianUpdateInput) {
    return this.db.technician.update({ where: { id: technicianId }, data });
  }

  skills() {
    return this.db.skill.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  }

  jobs(technicianId: string, where: Prisma.AppointmentWhereInput = {}) {
    return this.db.appointment.findMany({
      where: { technicianId, ...where }, orderBy: { slotStart: 'asc' }, include: JOB_LIST_INCLUDE,
    });
  }

  job(appointmentId: string) {
    return this.db.appointment.findUnique({ where: { id: appointmentId }, include: JOB_DETAIL_INCLUDE });
  }

  /** Saves what the job really was, and adds it to the car's repair history so the next diagnosis can learn from it. */
  saveOutcome(o: { repairId: string; vehicleId: string; predictedFault: string | null; actualFault: string; correct: boolean | null; note: string | null; summary: string; costInr: number }) {
    return this.db.$transaction(async (tx) => {
      const repair = await tx.repair.update({
        where: { id: o.repairId },
        data: { predictedFault: o.predictedFault, actualFault: o.actualFault, predictionCorrect: o.correct, outcomeNote: o.note, outcomeAt: new Date() },
      });
      await tx.repairHistory.create({ data: { vehicleId: o.vehicleId, fault: o.actualFault, summary: o.summary, costInr: o.costInr, performedAt: new Date() } });
      return { actualFault: repair.actualFault, predictedFault: repair.predictedFault, correct: repair.predictionCorrect, note: repair.outcomeNote };
    });
  }

  vehicleHistory(vehicleId: string, excludeAppointmentId: string) {
    return Promise.all([
      this.db.appointment.findMany({
        where: { vehicleId, id: { not: excludeAppointmentId }, status: { in: ['COMPLETED', 'IN_PROGRESS'] } },
        orderBy: { slotStart: 'desc' }, take: 8, select: { id: true, serviceType: true, slotStart: true, status: true },
      }),
      this.db.repairHistory.findMany({ where: { vehicleId }, orderBy: { performedAt: 'desc' }, take: 8 }),
    ]);
  }

  addNote(repairId: string, authorId: string, text: string, visibleToCustomer: boolean) {
    return this.db.repairNote.create({ data: { repairId, authorId, text, visibleToCustomer } });
  }

  createPartRequests(appointmentId: string, requestedById: string, items: { partName: string; quantity: number; reason: string }[]) {
    return this.db.$transaction(items.map((item) => this.db.partRequest.create({ data: { appointmentId, requestedById, ...item } })));
  }

  async updateEnd(appointmentId: string, slotEnd: Date, repairId: string | undefined, stage: RepairStage, note: string) {
    await this.db.$transaction([
      this.db.appointment.update({ where: { id: appointmentId }, data: { slotEnd, eta: slotEnd } }),
      ...(repairId ? [this.db.repairEvent.create({ data: { repairId, stage, note } })] : []),
    ]);
  }

  admins() {
    return this.db.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true, email: true, language: true } });
  }
}
