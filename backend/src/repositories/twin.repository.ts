import type { PrismaClient } from '@prisma/client';

/** Read side of the digital twin: everything the scheduler needs to know about the lane right now. */
export class TwinRepository {
  constructor(private readonly db: PrismaClient) {}

  activeAppointments(dealershipId: string, range: { start: Date; end: Date }) {
    return this.db.appointment.findMany({
      where: { dealershipId, slotStart: { gte: range.start, lt: range.end }, status: { notIn: ['CANCELLED', 'COMPLETED'] } },
      include: {
        vehicle: { select: { make: true, model: true } },
        customer: { include: { user: { select: { name: true, language: true } } } },
        diagnosis: { include: { parts: { select: { partId: true } } } },
        supplierOrders: { where: { status: { in: ['PLACED', 'DELAYED'] } }, select: { partId: true, promisedAt: true } },
      },
    });
  }

  technicians(dealershipId: string) {
    return this.db.technician.findMany({ where: { dealershipId }, include: { ratings: { select: { stars: true } } } });
  }

  bays(dealershipId: string) {
    return this.db.serviceBay.findMany({ where: { dealershipId } });
  }

  serviceRequirements() {
    return this.db.serviceType.findMany({ select: { name: true, skill: true, bayKind: true } });
  }

  parts(partIds: string[]) {
    return this.db.part.findMany({ where: { id: { in: partIds } } });
  }

  ownStock(dealershipId: string, partIds: string[]) {
    return this.db.inventoryItem.findMany({ where: { dealershipId, partId: { in: partIds } }, select: { partId: true, quantity: true } });
  }

  sisterStock(dealershipId: string, partIds: string[]) {
    return this.db.inventoryItem.findMany({
      where: { dealershipId: { not: dealershipId }, partId: { in: partIds }, quantity: { gt: 0 } },
      include: { dealership: { select: { id: true, name: true, city: true } } },
    });
  }

  suppliers() {
    return this.db.supplier.findMany();
  }

  primaryDealershipId() {
    return this.db.dealership.findFirst({ where: { isPrimary: true }, select: { id: true } }).then((d) => d?.id ?? null);
  }

}
