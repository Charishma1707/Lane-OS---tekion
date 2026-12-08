import type { Prisma, PrismaClient } from '@prisma/client';

const VISIT = {
  select: {
    id: true, status: true, serviceType: true, customerId: true, technicianId: true, slotEnd: true,
    vehicle: { select: { id: true, make: true, model: true, registrationNo: true, warrantyExpires: true } },
    customer: { select: { user: { select: { id: true, name: true, email: true, language: true } } } },
    technician: { select: { name: true } },
  },
} satisfies Prisma.AppointmentDefaultArgs;

const WITH_VISIT = { appointment: VISIT } satisfies Prisma.FollowUpInclude;

/** Database access for the check-in asked after a finished visit. */
export class FollowUpRepository {
  constructor(private readonly db: PrismaClient) {}

  visit(appointmentId: string) {
    return this.db.appointment.findUnique({
      where: { id: appointmentId },
      select: { ...VISIT.select, followUp: { select: { id: true, status: true } } },
    });
  }

  /** Finished visits in the window that nobody has been asked about. */
  due(from: Date) {
    return this.db.appointment.findMany({
      where: { status: 'COMPLETED', slotEnd: { gte: from }, followUp: { is: null } },
      orderBy: { slotEnd: 'desc' }, take: 300, ...VISIT,
    });
  }

  list() {
    return this.db.followUp.findMany({ orderBy: { sentAt: 'desc' }, take: 200, include: WITH_VISIT });
  }

  byId(id: string) {
    return this.db.followUp.findUnique({ where: { id }, include: WITH_VISIT });
  }

  mine(customerId: string) {
    return this.db.followUp.findMany({ where: { status: 'ASKED', appointment: { customerId } }, orderBy: { sentAt: 'desc' }, include: WITH_VISIT });
  }

  create(appointmentId: string) {
    return this.db.followUp.create({ data: { appointmentId }, select: { id: true } });
  }

  /** Saves the answer only if none was given yet; returns how many rows changed. */
  answer(appointmentId: string, data: Prisma.FollowUpUpdateManyMutationInput) {
    return this.db.followUp.updateMany({ where: { appointmentId, status: 'ASKED' }, data }).then((r) => r.count);
  }

  setHint(appointmentId: string, data: { hint: string; detail: Prisma.InputJsonValue }) {
    return this.db.followUp.update({ where: { appointmentId }, data, select: { id: true } });
  }

  /** Moves it on only from the given states, so two clicks cannot both act. */
  claim(id: string, from: string[], data: Prisma.FollowUpUpdateManyMutationInput) {
    return this.db.followUp.updateMany({ where: { id, status: { in: from } }, data }).then((r) => r.count);
  }

  update(id: string, data: Prisma.FollowUpUpdateInput) {
    return this.db.followUp.update({ where: { id }, data, select: { id: true } });
  }

  serviceSkill(name: string) {
    return this.db.serviceType.findFirst({ where: { name }, select: { skill: true } }).then((s) => s?.skill ?? null);
  }

  admins() {
    return this.db.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true, email: true, language: true } });
  }
}
