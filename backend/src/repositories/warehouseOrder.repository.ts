import type { PrismaClient } from '@prisma/client';

const PART_NAME = { part: { select: { name: true, sku: true } } } as const;

export interface NewOrder {
  warehouseId: string; partId: string; dealershipId: string; appointmentId?: string; quantity: number; expectedAt: Date; orderedById: string;
}

/** Database access for parts ordered from warehouses. */
export class WarehouseOrderRepository {
  constructor(private readonly db: PrismaClient) {}

  warehouse(id: string) {
    return this.db.warehouse.findUnique({ where: { id } });
  }

  part(id: string) {
    return this.db.part.findUnique({ where: { id }, select: { id: true, name: true } });
  }

  compatibleParts(model: string) {
    return this.db.part.findMany({ where: { compatibleModels: { has: model } }, select: { id: true, name: true, sku: true } });
  }

  dealership(id: string) {
    return this.db.dealership.findUnique({ where: { id }, select: { latitude: true, longitude: true } });
  }

  job(appointmentId: string) {
    return this.db.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true, dealershipId: true, status: true, slotStart: true, vehicle: { select: { model: true } },
        partRequests: {
          where: { status: { notIn: ['ARRIVED', 'REJECTED'] } },
          include: { reservation: { include: { warehouse: { select: { name: true } } } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  /** Warehouses in use that hold this part. */
  holding(partId: string) {
    return this.db.warehouseStock.findMany({ where: { partId, quantity: { gt: 0 }, warehouse: { isActive: true } }, include: { warehouse: true } });
  }

  request(id: string) {
    return this.db.partRequest.findUnique({ where: { id }, select: { appointmentId: true, partName: true, appointment: { select: { vehicle: { select: { model: true } } } } } });
  }

  openOrderFor(appointmentId: string, partId: string) {
    return this.db.warehouseOrder.findFirst({ where: { appointmentId, partId, status: 'ORDERED' }, include: { warehouse: { select: { name: true } } } });
  }

  /** What the warehouse holds, less what is already on order from it. */
  async free(warehouseId: string, partId: string, db: Pick<PrismaClient, 'warehouseStock' | 'warehouseOrder'> = this.db) {
    const [stock, open] = await Promise.all([
      db.warehouseStock.findUnique({ where: { warehouseId_partId: { warehouseId, partId } } }),
      db.warehouseOrder.aggregate({ where: { warehouseId, partId, status: 'ORDERED' }, _sum: { quantity: true } }),
    ]);
    return (stock?.quantity ?? 0) - (open._sum.quantity ?? 0);
  }

  /** Records the order if enough is still free. The stock row is locked first, so two orders cannot take the same units. */
  createIfFree(data: NewOrder) {
    return this.db.$transaction(async (tx) => {
      await tx.warehouseStock.updateMany({ where: { warehouseId: data.warehouseId, partId: data.partId }, data: { quantity: { increment: 0 } } });
      if ((await this.free(data.warehouseId, data.partId, tx)) < data.quantity) return null;
      return tx.warehouseOrder.create({ data });
    }, { timeout: 30_000, maxWait: 15_000 });
  }

  order(id: string) {
    return this.db.warehouseOrder.findUnique({ where: { id }, include: PART_NAME });
  }

  /** Moves the stock from the warehouse to our shelf, once. Returns false if the order is no longer open. */
  receive(id: string, userId: string, at: Date) {
    return this.db.$transaction(async (tx) => {
      const claimed = await tx.warehouseOrder.updateMany({ where: { id, status: 'ORDERED' }, data: { status: 'RECEIVED', receivedById: userId, receivedAt: at } });
      if (!claimed.count) return false;
      const { warehouseId, partId, dealershipId, quantity } = await tx.warehouseOrder.findUniqueOrThrow({ where: { id } });
      const taken = await tx.warehouseStock.updateMany({ where: { warehouseId, partId, quantity: { gte: quantity } }, data: { quantity: { decrement: quantity } } });
      // A booking may have reserved some of these meanwhile: the count never goes below zero.
      if (!taken.count) await tx.warehouseStock.updateMany({ where: { warehouseId, partId }, data: { quantity: 0 } });
      await tx.inventoryItem.upsert({
        where: { dealershipId_partId: { dealershipId, partId } },
        update: { quantity: { increment: quantity } },
        create: { dealershipId, partId, quantity },
      });
      return true;
    }, { timeout: 30_000, maxWait: 15_000 });
  }

  async cancel(id: string) {
    const { count } = await this.db.warehouseOrder.updateMany({ where: { id, status: 'ORDERED' }, data: { status: 'CANCELLED' } });
    return count > 0;
  }

  /** Part requests that nothing is on its way for yet. */
  waitingRequests(dealershipId: string) {
    return this.db.partRequest.findMany({
      where: { status: { in: ['REQUESTED', 'APPROVED'] }, reservation: { is: null }, appointment: { dealershipId, status: { notIn: ['CANCELLED', 'COMPLETED'] } } },
      select: { id: true, appointmentId: true, partName: true, quantity: true, appointment: { select: { slotStart: true, vehicle: { select: { model: true } } } } },
    });
  }

  orders(warehouseId: string) {
    return this.db.warehouseOrder.findMany({
      where: { warehouseId }, orderBy: { createdAt: 'desc' }, take: 50,
      include: { ...PART_NAME, appointment: { select: { id: true, serviceType: true, vehicle: { select: { registrationNo: true } } } } },
    });
  }

  stock(warehouseId: string, search?: string) {
    return this.db.warehouseStock.findMany({
      where: { warehouseId, ...(search ? { part: { OR: [{ name: { contains: search, mode: 'insensitive' } }, { sku: { contains: search, mode: 'insensitive' } }] } } : {}) },
      include: PART_NAME, orderBy: { part: { name: 'asc' } }, take: 50,
    });
  }

  onOrder(warehouseId: string) {
    return this.db.warehouseOrder.groupBy({ by: ['partId'], where: { warehouseId, status: 'ORDERED' }, _sum: { quantity: true } });
  }
}
