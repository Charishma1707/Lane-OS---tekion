/**
 * Seed entry point: `npm run db:seed` (from /backend).
 * Wipes all data, then rebuilds a consistent, linked Indian dealership dataset.
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { persistAppointments, planAppointments } from './appointments';
import { seedContent } from './content';
import { seedAuditLogs, seedNotifications } from './communications';
import { persistDiagnoses } from './diagnoses';
import { seedSchedule, seedSupplierOrders } from './operations';
import { seedParts } from './parts';
import { seedPeople } from './people';
import { seedInvoices, seedRepairHistory, seedRepairs } from './repairs';
import { seedResources } from './resources';
import type { SeedContext } from './types';
import { seedVehicles } from './vehicles';
import { seedWarehouses } from './warehouses';

export const DEMO_PASSWORD = 'Laneos@123';

async function truncateAll(prisma: PrismaClient): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
      AND tablename NOT IN ('_prisma_migrations', 'ServiceType', 'Faq', 'Testimonial', 'Skill', 'MaintenanceRule')`; // content (and its translations) survives a reseed
  const list = tables.map((t) => `"${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

async function step(label: string, action: () => Promise<void>): Promise<void> {
  const started = Date.now();
  await action();
  console.log(`  ✓ ${label} (${Date.now() - started} ms)`);
}

async function printSummary(prisma: PrismaClient): Promise<void> {
  const counts = {
    customers: await prisma.customer.count(),
    vehicles: await prisma.vehicle.count(),
    technicians: await prisma.technician.count(),
    bays: await prisma.serviceBay.count(),
    inventoryItems: await prisma.inventoryItem.count(),
    appointments: await prisma.appointment.count(),
    repairHistory: await prisma.repairHistory.count(),
    notifications: await prisma.notification.count(),
    suppliers: await prisma.supplier.count(),
    dealerships: await prisma.dealership.count(),
  };
  console.table(counts);
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  const ctx = {
    prisma, passwordHash: await bcrypt.hash(DEMO_PASSWORD, 10),
    sisterDealershipIds: [], advisorUserIds: [], customers: [], vehicles: [], technicians: [],
    bays: [], parts: [], supplierIds: [], appointments: [],
  } as unknown as SeedContext;

  console.log('Seeding LaneOS...');
  await step('truncate existing data', () => truncateAll(prisma));
  await step('services, FAQs and testimonials', () => seedContent(prisma));
  await step('dealerships, staff, customers', () => seedPeople(ctx));
  await step('technicians and bays', () => seedResources(ctx));
  await step('suppliers, parts, inventory', () => seedParts(ctx));
  await step('vehicles', () => seedVehicles(ctx));
  await step('warehouses and their stock', () => seedWarehouses(prisma));

  const specs = planAppointments(ctx);
  await step('complaints and diagnoses', () => persistDiagnoses(ctx, specs));
  await step('appointments', () => persistAppointments(ctx, specs));
  await step('repairs and timelines', () => seedRepairs(ctx));
  await step('repair history', () => seedRepairHistory(ctx));
  await step('invoices', () => seedInvoices(ctx));
  await step('baseline schedule', () => seedSchedule(ctx));
  await step('supplier orders', () => seedSupplierOrders(ctx));
  // No approvals, disruptions, agent runs or analytics are seeded: they come only from real use of the app.
  await step('notifications and emails', () => seedNotifications(ctx));
  await step('audit logs', () => seedAuditLogs(ctx));

  await printSummary(prisma);
  console.log(`Demo logins (password ${DEMO_PASSWORD}): customer@laneos.dev, technician@laneos.dev, admin@laneos.dev (advisor@ and manager@ are admins too)`);
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
