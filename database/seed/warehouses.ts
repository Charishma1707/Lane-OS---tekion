/**
 * Sample warehouses and their stock: `npm run db:seed:warehouses` (from /backend).
 * Safe to run any time: it adds what is missing and never overwrites quantities you have changed, except that the
 * far-only parts (for trying reschedules) are set back to zero everywhere but the far warehouses.
 */
import type { PrismaClient } from '@prisma/client';

const DEALERSHIP_POSITIONS: Record<string, [number, number]> = {
  Pune: [18.559, 73.7868], Mumbai: [19.1136, 72.8697], Nashik: [20.0059, 73.7897],
};

const WAREHOUSES = [
  { name: 'Pune Parts Hub (Chakan)', city: 'Pune', latitude: 18.7606, longitude: 73.8636, dispatchHours: 2 },
  { name: 'Mumbai Parts Hub (Bhiwandi)', city: 'Mumbai', latitude: 19.2967, longitude: 73.0631, dispatchHours: 3 },
  { name: 'Hyderabad Warehouse', city: 'Hyderabad', latitude: 17.385, longitude: 78.4867, dispatchHours: 4 },
  { name: 'Bengaluru Warehouse', city: 'Bengaluru', latitude: 12.9716, longitude: 77.5946, dispatchHours: 4 },
  { name: 'Delhi NCR Warehouse (Gurugram)', city: 'Gurugram', latitude: 28.4595, longitude: 77.0266, dispatchHours: 6 },
];

/**
 * Far away and slow to dispatch: the only places that hold the parts below. A technician asking for one of these makes
 * the part arrive about two days later, after the visit, so the reschedule offer can be tried on the live site.
 */
const FAR_WAREHOUSES = [
  { name: 'Kolkata Central Warehouse', city: 'Kolkata', latitude: 22.5726, longitude: 88.3639, dispatchHours: 36 },
  { name: 'Chennai Port Warehouse', city: 'Chennai', latitude: 13.0827, longitude: 80.2707, dispatchHours: 24 },
];
const FAR_ONLY_PARTS = ['Alternator Assembly', 'Timing Belt Kit'];

export async function seedWarehouses(prisma: PrismaClient): Promise<void> {
  for (const dealership of await prisma.dealership.findMany({ where: { latitude: null } })) {
    const position = DEALERSHIP_POSITIONS[dealership.city];
    if (position) await prisma.dealership.update({ where: { id: dealership.id }, data: { latitude: position[0], longitude: position[1] } });
  }
  await prisma.warehouse.createMany({ data: WAREHOUSES, skipDuplicates: true });
  const warehouses = await prisma.warehouse.findMany({ orderBy: { name: 'asc' } });
  const parts = await prisma.part.findMany({ select: { id: true }, orderBy: { sku: 'asc' } });
  // Each warehouse carries a different slice of the catalogue, so the nearest one does not always have the part.
  const data = warehouses.flatMap((w, wi) => parts.flatMap((p, pi) => ((pi + wi) % 3 === 0 ? [] : [{ warehouseId: w.id, partId: p.id, quantity: 2 + ((pi * 7 + wi) % 9) }])));
  await prisma.warehouseStock.createMany({ data, skipDuplicates: true });
  await seedFarOnlyParts(prisma);
}

/** Out of stock at every service centre and nearby warehouse; only the far warehouses have them. Safe to run again. */
async function seedFarOnlyParts(prisma: PrismaClient): Promise<void> {
  await prisma.warehouse.createMany({ data: FAR_WAREHOUSES, skipDuplicates: true });
  const far = await prisma.warehouse.findMany({ where: { name: { in: FAR_WAREHOUSES.map((w) => w.name) } }, select: { id: true } });
  const parts = await prisma.part.findMany({ where: { OR: FAR_ONLY_PARTS.map((name) => ({ name: { endsWith: name } })) }, select: { id: true } });
  const partIds = parts.map((p) => p.id);
  const farIds = far.map((w) => w.id);
  await prisma.inventoryItem.updateMany({ where: { partId: { in: partIds } }, data: { quantity: 0 } });
  await prisma.warehouseStock.updateMany({ where: { partId: { in: partIds }, warehouseId: { notIn: farIds } }, data: { quantity: 0 } });
  await prisma.warehouseStock.createMany({
    data: far.flatMap((w, i) => partIds.map((partId) => ({ warehouseId: w.id, partId, quantity: i === 0 ? 6 : 4 }))), skipDuplicates: true,
  });
}
