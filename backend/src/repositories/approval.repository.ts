import type { ApprovalKind, ApprovalStatus, Prisma, PrismaClient } from '@prisma/client';

const INCLUDE = {
  appointment: {
    select: {
      id: true, serviceType: true, slotStart: true,
      vehicle: { select: { make: true, model: true, registrationNo: true } },
      customer: { include: { user: { select: { name: true } } } },
    },
  },
  decidedBy: { select: { name: true } },
} satisfies Prisma.ApprovalInclude;

/** Approval queue rows and their decisions. */
export class ApprovalRepository {
  constructor(private readonly db: PrismaClient) {}

  list(filter: { status?: ApprovalStatus; kind?: ApprovalKind }) {
    return this.db.approval.findMany({ where: filter, orderBy: { createdAt: 'desc' }, include: INCLUDE, take: 100 });
  }

  findById(id: string) {
    return this.db.approval.findUnique({ where: { id }, include: INCLUDE });
  }

  decide(id: string, status: ApprovalStatus, decidedById: string) {
    return this.db.approval.update({
      where: { id }, data: { status, decidedById, decidedAt: new Date() }, include: INCLUDE,
    });
  }

  pendingByKind() {
    return this.db.approval.groupBy({ by: ['kind'], where: { status: 'PENDING' }, _count: { _all: true } });
  }
}
