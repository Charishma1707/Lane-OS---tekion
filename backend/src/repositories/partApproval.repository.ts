import type { Prisma, PrismaClient } from '@prisma/client';

const USER = { select: { id: true, name: true, email: true, language: true } } as const;

/** Database access for approving extra parts. */
export class PartApprovalRepository {
  constructor(private readonly db: PrismaClient) {}

  job(appointmentId: string) {
    return this.db.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true, status: true, serviceType: true, customerId: true, technicianId: true,
        vehicle: { select: { model: true, registrationNo: true } },
        customer: { select: { user: USER } },
        technician: { select: { name: true, user: USER } },
        partRequests: { orderBy: { createdAt: 'asc' } },
      },
    });
  }

  prices(vehicleModel: string) {
    return this.db.part.findMany({ where: { compatibleModels: { has: vehicleModel } }, select: { name: true, sku: true, unitPriceInr: true } });
  }

  ask(requestId: string, unitPriceInr: number | null) {
    return this.db.partRequest.update({ where: { id: requestId }, data: { approval: 'PENDING', unitPriceInr }, select: { id: true } });
  }

  /** Changes it only from the given states, so two answers cannot both count. */
  answer(requestId: string, from: string[], data: Prisma.PartRequestUpdateManyMutationInput) {
    return this.db.partRequest.updateMany({ where: { id: requestId, approval: { in: from }, status: { not: 'REJECTED' } }, data }).then((r) => r.count);
  }

  setVoice(requestId: string, voiceKey: string) {
    return this.db.partRequest.update({ where: { id: requestId }, data: { voiceKey }, select: { id: true } });
  }

  admins() {
    return this.db.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true, name: true, email: true, language: true } });
  }
}
