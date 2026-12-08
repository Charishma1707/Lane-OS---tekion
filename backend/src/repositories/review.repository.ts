import type { Prisma, PrismaClient } from '@prisma/client';

const JOB_INCLUDE = {
  customer: { include: { user: { select: { id: true, name: true, email: true, language: true } } } },
  technician: { include: { user: { select: { id: true, name: true, email: true, language: true } } } },
  vehicle: { select: { make: true, model: true } },
  diagnosis: { include: { parts: { include: { part: true } } } },
  repair: { select: { id: true, stage: true } },
  partRequests: { select: { id: true, partName: true, status: true, approval: true } },
  services: { select: { origin: true, approval: true, priceInr: true } },
} satisfies Prisma.AppointmentInclude;

export interface DiagnosisChange {
  id: string;
  data: Prisma.DiagnosisUpdateInput;
  parts: { partId: string; quantity: number }[];
}

/** Database access for checking a booking before it is promised to the customer. */
export class ReviewRepository {
  constructor(private readonly db: PrismaClient) {}

  job(appointmentId: string) {
    return this.db.appointment.findUnique({ where: { id: appointmentId }, include: JOB_INCLUDE });
  }

  service(fault: string) {
    return this.db.serviceType.findFirst({ where: { fault }, orderBy: [{ active: 'desc' }, { sortOrder: 'asc' }] });
  }

  activeServices() {
    return this.db.serviceType.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } });
  }

  compatibleParts(model: string) {
    return this.db.part.findMany({ where: { compatibleModels: { has: model } }, select: { id: true, name: true, unitPriceInr: true }, orderBy: { name: 'asc' } });
  }

  /**
   * Moves a job out of a waiting state together with its new plan and diagnosis.
   * Returns false, changing nothing, when someone else moved it first or it was cancelled.
   */
  transition(appointmentId: string, from: string | null, data: Prisma.AppointmentUncheckedUpdateManyInput, diagnosis?: DiagnosisChange) {
    return this.db.$transaction(async (tx) => {
      const claimed = await tx.appointment.updateMany({ where: { id: appointmentId, workState: from as never, status: { not: 'CANCELLED' } }, data });
      if (!claimed.count) return false;
      if (diagnosis) {
        await tx.diagnosisPart.deleteMany({ where: { diagnosisId: diagnosis.id } });
        await tx.diagnosis.update({
          where: { id: diagnosis.id },
          data: { ...diagnosis.data, parts: { create: diagnosis.parts.map((p) => ({ partId: p.partId, quantity: p.quantity })) } },
        });
      }
      return true;
    }, { timeout: 30_000, maxWait: 15_000 });
  }

  /** Writes the outcome of the parts check. Returns false, changing nothing, if the booking was cancelled meanwhile. */
  async settle(appointmentId: string, data: Prisma.AppointmentUncheckedUpdateManyInput) {
    const { count } = await this.db.appointment.updateMany({ where: { id: appointmentId, status: { not: 'CANCELLED' } }, data });
    return count > 0;
  }

  /** Moves a repair to its new time once: false if it was already moved or cancelled. */
  async reschedule(appointmentId: string, from: Date, data: Prisma.AppointmentUncheckedUpdateManyInput) {
    const { count } = await this.db.appointment.updateMany({ where: { id: appointmentId, slotStart: from, status: { notIn: ['CANCELLED', 'COMPLETED'] } }, data });
    return count > 0;
  }

  createPartRequests(appointmentId: string, requestedById: string, items: { partName: string; quantity: number; reason: string }[]) {
    return this.db.$transaction(items.map((item) => this.db.partRequest.create({ data: { appointmentId, requestedById, ...item } })));
  }

  admins() {
    return this.db.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true, email: true, language: true } });
  }
}
