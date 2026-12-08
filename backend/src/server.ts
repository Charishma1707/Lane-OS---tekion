import { createApp } from './app';
import { env } from './config/env';
import { buildContainer } from './container';
import { prisma } from './database/prisma';
import { scheduleDailyReminders } from './services/reminders/dailySchedule';

const container = buildContainer();
const app = createApp(container);
const server = app.listen(env.PORT, () => {
  console.log(`LaneOS API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

const { reminders } = container.services;
if (env.REMINDERS_AUTO_RUN) scheduleDailyReminders(reminders, () => reminders.lastRunAt(), env.REMINDERS_RUN_HOUR_IST);

// Close cleanly so Render redeploys do not leave dangling database connections.
async function shutdown(): Promise<void> {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
