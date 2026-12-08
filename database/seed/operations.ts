/** Schedule baseline and supplier orders. */
import { addMinutes, int, istDate, newId, pick } from './helpers';
import type { SeedContext } from './types';

const DEMO_PART_SKU = 'TOY-INN-BRKPAD';

/** v1 schedule = today's assigned jobs. The solver later writes v2, v3... as it replans. */
export async function seedSchedule(ctx: SeedContext): Promise<void> {
  const scheduleId = newId();
  await ctx.prisma.schedule.create({
    data: { id: scheduleId, version: 1, reason: 'Initial daily plan (seed)', objective: 0 },
  });
  const rows = ctx.appointments
    .filter((a) => a.isToday && a.technicianId && a.bayId)
    .map((a) => ({
      id: newId(), scheduleId, appointmentId: a.id, technicianId: a.technicianId!, bayId: a.bayId!,
      startAt: a.slotStart, endAt: a.slotEnd,
    }));
  await ctx.prisma.scheduleAssignment.createMany({ data: rows });
}

/** 60 supplier orders for upcoming jobs plus the demo order that the "Simulate Parts Delay" button targets. */
export async function seedSupplierOrders(ctx: SeedContext): Promise<void> {
  const demoAppt = ctx.appointments.find((a) => a.isDemo)!;
  const demoPart = ctx.parts.find((p) => p.sku === DEMO_PART_SKU)!;
  const statuses = ['PLACED', 'PLACED', 'RECEIVED', 'RECEIVED', 'DELAYED'];

  const orders = Array.from({ length: 60 }, () => {
    const status = pick(statuses);
    const promisedAt = status === 'RECEIVED' ? istDate(-int(1, 10), 12) : istDate(int(0, 4), int(10, 16));
    return {
      id: newId(), supplierId: pick(ctx.supplierIds), partId: pick(ctx.parts).id,
      quantity: int(1, 6), promisedAt, status,
      originalPromisedAt: status === 'DELAYED' ? addMinutes(promisedAt, -int(180, 720)) : null,
    };
  });

  orders.push({
    id: newId(), supplierId: ctx.supplierIds[0], partId: demoPart.id, quantity: 1,
    promisedAt: istDate(0, 10, 45), status: 'PLACED', originalPromisedAt: null,
    // linked below via a separate field to keep the generic rows homogeneous
  });
  const demoOrderId = orders[orders.length - 1].id;

  await ctx.prisma.supplierOrder.createMany({ data: orders });
  await ctx.prisma.supplierOrder.update({ where: { id: demoOrderId }, data: { appointmentId: demoAppt.id } });
}
