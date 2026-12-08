/** Runs only the warehouse seed (see warehouses.ts for what it adds and keeps): `npm run db:seed:warehouses` from /backend. */
import { PrismaClient } from '@prisma/client';
import { seedWarehouses } from './warehouses';

const prisma = new PrismaClient();
seedWarehouses(prisma)
  .then(async () => console.log(`Warehouses ready: ${await prisma.warehouse.count()} warehouses, ${await prisma.warehouseStock.count()} stock rows`))
  .finally(() => prisma.$disconnect());
