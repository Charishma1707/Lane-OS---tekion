import type { AppointmentStatus, Prisma, PrismaClient } from '@prisma/client';

const LIST_INCLUDE = {
  customer: { include: { user: { select: { name: true, phone: true, language: true } } } },
  vehicle: { select: { id: true, make: true, model: true, registrationNo: true } },
  technician: { select: { id: true, name: true } },
  bay: { select: { id: true, code: true } },
} satisfies Prisma.AppointmentInclude;

const DETAIL_INCLUDE = {
  ...LIST_INCLUDE,
  // the extra technician facts explain the choice to the customer
  technician: { select: { id: true, name: true, skills: true, experienceYears: true, languages: true } },
  diagnosis: { include: { parts: { include: { part: true } }, complaint: { include: { images: true } } } },
  repair: { include: { events: { orderBy: { createdAt: 'asc' } }, images: { orderBy: { createdAt: 'desc' } }, notes: { where: { visibleToCustomer: true }, orderBy: { createdAt: 'desc' } } } },
  disruptions: { orderBy: { createdAt: 'desc' }, take: 5 },
  invoice: true,
  rating: { select: { stars: true, comment: true } },
  // never the hint or the part guess: those are for the service team
  followUp: { select: { status: true, sentAt: true, answeredAt: true } },
} satisfies Prisma.AppointmentInclude;

/** Appointment reads and writes, with the related rows each screen needs. */
export class AppointmentRepository {
  constructor(private readonly db: PrismaClient) {}

  list(where: Prisma.AppointmentWhereInput, skip: number, take: number) {
    return this.db.$transaction([
      this.db.appointment.findMany({ where, skip, take, orderBy: { slotStart: 'asc' }, include: LIST_INCLUDE }),
      this.db.appointment.count({ where }),
    ]);
  }

  /** One customer's visits that are not finished or cancelled, for the chat to report on. */
  openFor(customerId: string) {
    return this.db.appointment.findMany({
      where: { customerId, status: { notIn: ['COMPLETED', 'CANCELLED'] } }, orderBy: { slotStart: 'desc' }, take: 3,
      select: {
        id: true, serviceType: true, status: true, workState: true, slotStart: true,
        vehicle: { select: { registrationNo: true } }, technician: { select: { name: true } }, repair: { select: { stage: true } },
      },
    });
  }

  findDetail(id: string) {
    return this.db.appointment.findUnique({ where: { id }, include: DETAIL_INCLUDE });
  }

  /** The skill the admin's service list asks for, if the service is in it. */
  async serviceSkill(name: string): Promise<string | null> {
    const service = await this.db.serviceType.findFirst({ where: { name }, select: { skill: true } });
    return service?.skill ?? null;
  }

  findById(id: string) {
    return this.db.appointment.findUnique({ where: { id } });
  }

  updateStatus(id: string, status: AppointmentStatus) {
    return this.db.appointment.update({ where: { id }, data: { status } });
  }

  countByStatus(range: { start: Date; end: Date }) {
    return this.db.appointment.groupBy({
      by: ['status'],
      where: { slotStart: { gte: range.start, lt: range.end } },
      _count: { _all: true },
    });
  }

  countWalkIns(range: { start: Date; end: Date }) {
    return this.db.appointment.count({
      where: { source: 'WALK_IN', slotStart: { gte: range.start, lt: range.end }, status: { not: 'CANCELLED' } },
    });
  }
}
