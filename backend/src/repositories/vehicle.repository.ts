import type { Prisma, PrismaClient } from '@prisma/client';

/** Vehicles with their owner, history and appointments. */
export class VehicleRepository {
  constructor(private readonly db: PrismaClient) {}

  list(where: Prisma.VehicleWhereInput, skip: number, take: number) {
    return this.db.$transaction([
      this.db.vehicle.findMany({
        where, skip, take, orderBy: { createdAt: 'desc' },
        include: { customer: { include: { user: { select: { name: true } } } } },
      }),
      this.db.vehicle.count({ where }),
    ]);
  }

  findById(id: string) {
    return this.db.vehicle.findUnique({ where: { id }, include: { customer: true } });
  }

  /** True when this technician has (or had) a job on the vehicle: the only reason a technician may see it. */
  technicianHasJob(vehicleId: string, technicianId: string) {
    return this.db.appointment.count({ where: { vehicleId, technicianId } }).then((n) => n > 0);
  }

  create(data: Prisma.VehicleUncheckedCreateInput) {
    return this.db.vehicle.create({ data });
  }

  update(id: string, data: Prisma.VehicleUpdateInput) {
    return this.db.vehicle.update({ where: { id }, data });
  }

  delete(id: string) {
    return this.db.vehicle.delete({ where: { id } });
  }

  /** Past repairs plus appointments, newest first: powers the customer "vehicle history" page. */
  async history(vehicleId: string) {
    const [repairs, appointments] = await Promise.all([
      this.db.repairHistory.findMany({ where: { vehicleId }, orderBy: { performedAt: 'desc' } }),
      this.db.appointment.findMany({
        where: { vehicleId },
        orderBy: { slotStart: 'desc' },
        take: 30,
        select: { id: true, serviceType: true, status: true, slotStart: true, invoice: { select: { totalInr: true } } },
      }),
    ]);
    return { repairs, appointments };
  }
}
