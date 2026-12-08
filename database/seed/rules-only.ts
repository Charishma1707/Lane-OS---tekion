/** Adds or updates only the service reminder rules (safe to run any time): `npm run db:seed:rules` from /backend. */
import { PrismaClient } from '@prisma/client';
import { seedMaintenanceRules } from './content';

const prisma = new PrismaClient();
seedMaintenanceRules(prisma)
  .then(async () => console.log(`Reminder rules ready: ${await prisma.maintenanceRule.count()}`))
  .finally(() => prisma.$disconnect());
