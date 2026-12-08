import type { PrismaClient } from '@prisma/client';

const SEEDED_DISRUPTION_NOTE = 'Historical disruption (seed)';

/** Puts the demo day back the way the seed left it, so the story can be replayed. */
export class DemoRepository {
  constructor(private readonly db: PrismaClient) {}

  async resetToBaseline(): Promise<{ restoredAppointments: number; removedDisruptions: number; restoredStockUnits: number }> {
    const baseline = await this.db.schedule.findFirst({ where: { version: 1 }, include: { assignments: true } });

    // Filter in JS: a SQL JSON "not equals" skips rows where the key is missing (NULL logic).
    const everyDisruption = await this.db.disruption.findMany({ select: { id: true, appointmentId: true, createdAt: true, payload: true } });
    const removable = everyDisruption.filter((d) => (d.payload as { note?: string } | null)?.note !== SEEDED_DISRUPTION_NOTE);
    const disruptionIds = removable.map((d) => d.id);
    const earliest = removable.reduce<Date | null>((min, d) => (!min || d.createdAt < min ? d.createdAt : min), null);
    const affectedAppointmentIds = [...new Set(removable.map((d) => d.appointmentId))];

    const transfers = await this.db.auditLog.findMany({ where: { action: 'INVENTORY_TRANSFER' } });
    let restoredStockUnits = 0;

    await this.db.$transaction(async (tx) => {
      for (const log of transfers) {
        const detail = log.detail as { dealershipId: string; partId: string; quantity: number };
        await tx.inventoryItem.update({
          where: { dealershipId_partId: { dealershipId: detail.dealershipId, partId: detail.partId } },
          data: { quantity: { increment: detail.quantity } },
        });
        restoredStockUnits += detail.quantity;
      }
      await tx.auditLog.deleteMany({ where: { action: { in: ['INVENTORY_TRANSFER', 'DISRUPTION_RESOLVED'] } } });

      await tx.approval.deleteMany({ where: { OR: [{ disruptionId: { in: disruptionIds } }, { payload: { path: ['workflow'], equals: 'BOOKING' } }] } });
      await tx.agentRun.deleteMany({ where: { disruptionId: { in: disruptionIds } } });
      await tx.disruption.deleteMany({ where: { id: { in: disruptionIds } } });

      for (const a of baseline?.assignments ?? []) {
        await tx.appointment.update({
          where: { id: a.appointmentId },
          data: { technicianId: a.technicianId, bayId: a.bayId, slotStart: a.startAt, slotEnd: a.endAt, eta: a.endAt, etaExplanation: { source: 'initial-booking', summary: 'Restored baseline plan.' } },
        });
      }
      // Jobs flagged by the simulation return to CONFIRMED and their delayed supplier orders return to their first promise.
      await tx.appointment.updateMany({ where: { id: { in: affectedAppointmentIds }, status: 'DELAYED' }, data: { status: 'CONFIRMED' } });
      const orders = await tx.supplierOrder.findMany({ where: { appointmentId: { in: affectedAppointmentIds }, status: { in: ['DELAYED', 'REROUTED'] } } });
      for (const order of orders) {
        await tx.supplierOrder.update({ where: { id: order.id }, data: { status: 'PLACED', promisedAt: order.originalPromisedAt ?? order.promisedAt, originalPromisedAt: null } });
      }
      if (baseline) await tx.schedule.deleteMany({ where: { version: { gt: 1 } } });

      if (earliest) {
        await tx.notification.deleteMany({ where: { createdAt: { gte: earliest }, user: { customer: { appointments: { some: { id: { in: affectedAppointmentIds } } } } } } });
        await tx.emailLog.deleteMany({ where: { createdAt: { gte: earliest }, toAddress: 'customer@laneos.dev' } });
      }
      await tx.analyticsDaily.deleteMany({ where: { replansAuto: { gt: 0 }, date: { gte: new Date(Date.now() - 36 * 3_600_000) } } });
    }, { timeout: 120_000, maxWait: 15_000 }); // many sequential updates over a remote connection

    return { restoredAppointments: baseline?.assignments.length ?? 0, removedDisruptions: disruptionIds.length, restoredStockUnits };
  }
}
