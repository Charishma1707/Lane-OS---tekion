import type { PrismaClient } from '@prisma/client';

export interface ReservationInput {
  partRequestId: string; partId: string; dealershipId: string; warehouseId: string | null; quantity: number;
  distanceKm: number | null; driveMinutes: number | null; estimated: boolean; expectedAt: Date;
}

/** All database access for warehouses, their stock and the parts set aside for jobs. */
export class WarehouseRepository {
  constructor(private readonly db: PrismaClient) {}

  dealership(id: string) {
    return this.db.dealership.findUnique({ where: { id } });
  }

  compatibleParts(model: string) {
    return this.db.part.findMany({ where: { compatibleModels: { has: model } }, select: { id: true, name: true, sku: true }, orderBy: { name: 'asc' } });
  }

  ownStock(dealershipId: string, partId: string) {
    return this.db.inventoryItem.findUnique({ where: { dealershipId_partId: { dealershipId, partId } } });
  }

  warehousesWith(partId: string, quantity: number) {
    return this.db.warehouse.findMany({ where: { isActive: true, stock: { some: { partId, quantity: { gte: quantity } } } } });
  }

  /** Takes the stock and records the reservation together. Returns null if someone else took it first. */
  reserve(input: ReservationInput) {
    return this.db.$transaction(async (tx) => {
      const where = { partId: input.partId, quantity: { gte: input.quantity } };
      const data = { quantity: { decrement: input.quantity } };
      let taken;
      if (input.warehouseId) {
        const at = { warehouseId: input.warehouseId, partId: input.partId };
        // Lock the row, then leave alone what the admin already has on order from this warehouse.
        await tx.warehouseStock.updateMany({ where: at, data: { quantity: { increment: 0 } } });
        const open = await tx.warehouseOrder.aggregate({ where: { ...at, status: 'ORDERED' }, _sum: { quantity: true } });
        taken = await tx.warehouseStock.updateMany({ where: { ...at, quantity: { gte: input.quantity + (open._sum.quantity ?? 0) } }, data });
      } else {
        taken = await tx.inventoryItem.updateMany({ where: { ...where, dealershipId: input.dealershipId }, data });
      }
      if (taken.count === 0) return null;
      await tx.partRequest.update({ where: { id: input.partRequestId }, data: { status: input.warehouseId ? 'ORDERED' : 'ARRIVED' } });
      return tx.partReservation.create({ data: input });
    });
  }

  request(id: string) {
    return this.db.partRequest.findUnique({
      where: { id },
      include: { reservation: true, appointment: { include: { vehicle: true, customer: { include: { user: true } }, technician: { include: { user: true } } } } },
    });
  }

  requests() {
    return this.db.partRequest.findMany({
      orderBy: { createdAt: 'desc' }, take: 100,
      include: {
        reservation: { include: { warehouse: { select: { name: true } }, part: { select: { name: true, sku: true } } } },
        appointment: { select: { serviceType: true, vehicle: { select: { registrationNo: true } } } },
      },
    });
  }

  markArrived(id: string) {
    return this.db.partRequest.update({ where: { id }, data: { status: 'ARRIVED' } });
  }

  /** Cancels a request and puts any reserved stock back where it came from. */
  reject(id: string) {
    return this.db.$transaction(async (tx) => {
      const r = await tx.partReservation.findUnique({ where: { partRequestId: id } });
      if (r && !r.releasedAt) {
        const data = { quantity: { increment: r.quantity } };
        if (r.warehouseId) await tx.warehouseStock.updateMany({ where: { warehouseId: r.warehouseId, partId: r.partId }, data });
        else await tx.inventoryItem.updateMany({ where: { dealershipId: r.dealershipId, partId: r.partId }, data });
        await tx.partReservation.update({ where: { id: r.id }, data: { releasedAt: new Date() } });
      }
      return tx.partRequest.update({ where: { id }, data: { status: 'REJECTED' } });
    });
  }

  list() {
    return this.db.warehouse.findMany({ orderBy: { name: 'asc' }, include: { stock: { select: { quantity: true } } } });
  }
}
