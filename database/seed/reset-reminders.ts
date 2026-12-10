/**
 * Clears every service reminder so the next "Run now" on the Revenue opportunities page finds the due services again
 * and sends them to the customers: `npm run db:reset-reminders` from /backend.
 * Safe to run any time. It touches only reminders; cars, visits, invoices and the rules stay as they are.
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
prisma.serviceReminder.deleteMany({})
  .then(({ count }) => console.log(`Cleared ${count} reminders. Press Run now on Revenue opportunities to send them again.`))
  .finally(() => prisma.$disconnect());
