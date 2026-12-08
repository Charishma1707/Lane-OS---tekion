import type { Prisma, PrismaClient } from '@prisma/client';

/** Agent runs/logs, audit logs and the recorded facts analytics are computed from: read-mostly "operations" data. */
export class ObservabilityRepository {
  constructor(private readonly db: PrismaClient) {}

  listAgentRuns(take: number) {
    return this.db.agentRun.findMany({
      orderBy: { startedAt: 'desc' }, take,
      include: { _count: { select: { logs: true } }, disruption: { select: { type: true } } },
    });
  }

  findAgentRun(id: string) {
    return this.db.agentRun.findUnique({
      where: { id },
      include: { logs: { orderBy: { createdAt: 'asc' } }, disruption: true },
    });
  }

  createAuditLog(data: { userId?: string; action: string; entity: string; entityId?: string; detail?: Prisma.InputJsonValue }) {
    return this.db.auditLog.create({ data });
  }

  listAuditLogs(take: number) {
    return this.db.auditLog.findMany({
      orderBy: { createdAt: 'desc' }, take, include: { user: { select: { name: true, role: true } } },
    });
  }

  // ---- analytics: read straight from what was recorded ----------------------------------------------------

  /** Visits by their day, cancelled ones left out, with who held them and for how long. */
  visitsSince(dealershipId: string, since: Date) {
    return this.db.appointment.findMany({
      where: { dealershipId, slotStart: { gte: since }, status: { not: 'CANCELLED' } },
      select: { slotStart: true, slotEnd: true, technicianId: true, source: true },
    });
  }

  /** Every recorded agent run: what started it, how long it took and how it ended. */
  runsSince(since: Date) {
    return this.db.agentRun.findMany({ where: { startedAt: { gte: since } }, select: { trigger: true, status: true, startedAt: true, durationMs: true } });
  }

  /** Disruptions, with how many approvals each needed and when it was settled. */
  disruptionsSince(since: Date) {
    return this.db.disruption.findMany({
      where: { createdAt: { gte: since } },
      select: { type: true, status: true, createdAt: true, resolvedAt: true, _count: { select: { approvals: true } } },
    });
  }

  approvalsSince(since: Date) {
    return this.db.approval.findMany({ where: { createdAt: { gte: since } }, select: { kind: true, status: true, createdAt: true, decidedAt: true } });
  }

  shifts(dealershipId: string) {
    return this.db.technician.findMany({ where: { dealershipId }, select: { shiftStartMin: true, shiftEndMin: true, leaveFrom: true, leaveUntil: true } });
  }
}
