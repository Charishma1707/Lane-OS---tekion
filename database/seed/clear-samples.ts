/**
 * Removes the sample items older seeds made up, so the approval queue, the AI monitor and analytics show only what
 * really happened: approvals with no workflow behind them, the "historical" disruptions with invented agent traces,
 * and the synthetic daily analytics rows. Real approvals, disruptions and runs are kept.
 *
 *   npm run db:clear-samples          (from backend/)
 */
import { PrismaClient } from '@prisma/client';

const SEEDED_DISRUPTION_NOTE = 'Historical disruption (seed)';
const SEEDED_STEPS = ['notify', 'route', 'snapshot', 'solve', 'source_parts'].join(',');

async function main() {
  const prisma = new PrismaClient();
  const approvals = await prisma.approval.findMany({ select: { id: true, payload: true } });
  const madeUp = approvals.filter((a) => !(a.payload as { workflow?: string } | null)?.workflow).map((a) => a.id);
  const disruptions = await prisma.disruption.findMany({ select: { id: true, payload: true } });
  const seeded = disruptions.filter((d) => (d.payload as { note?: string } | null)?.note === SEEDED_DISRUPTION_NOTE).map((d) => d.id);

  // Invented traces whose disruption a demo reset already removed: the seed's fixed five steps, and no disruption.
  const orphans = await prisma.agentRun.findMany({ where: { trigger: 'DISRUPTION', disruptionId: null }, select: { id: true, logs: { select: { step: true } } } });
  const invented = orphans.filter((r) => r.logs.map((l) => l.step).sort().join(',') === SEEDED_STEPS).map((r) => r.id);

  const [a, r, d, s] = await prisma.$transaction([
    prisma.approval.deleteMany({ where: { OR: [{ id: { in: madeUp } }, { disruptionId: { in: seeded } }] } }),
    prisma.agentRun.deleteMany({ where: { OR: [{ disruptionId: { in: seeded } }, { id: { in: invented } }] } }),
    prisma.disruption.deleteMany({ where: { id: { in: seeded } } }),
    prisma.analyticsDaily.deleteMany({}),
  ]);
  console.log(`Removed ${a.count} sample approvals, ${d.count} sample disruptions with ${r.count} invented runs, and ${s.count} synthetic analytics days.`);
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
