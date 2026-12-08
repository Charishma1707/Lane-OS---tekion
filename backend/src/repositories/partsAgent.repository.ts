import type { Prisma, PrismaClient } from '@prisma/client';
import type { LogStep } from '../types/ai';
import type { WarehouseOrderRepository } from './warehouseOrder.repository';
import type { WorkflowRepository } from './workflow.repository';

const USER = { select: { id: true, name: true, email: true, language: true } } as const;
const TRIGGER = 'PARTS_AGENT';

export interface NewSource { warehouseId: string | null; expectedAt: Date; distanceKm: number | null; driveMinutes: number | null; estimated: boolean }
interface Proposal { requestId: string; warehouseId: string | null }

/** Database access for handling a late part. */
export class PartsAgentRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly orders: WarehouseOrderRepository,
    private readonly runs: WorkflowRepository,
  ) {}

  request(id: string) {
    return this.db.partRequest.findUnique({
      where: { id },
      include: {
        reservation: { include: { warehouse: { select: { name: true } }, part: { select: { name: true, unitPriceInr: true } } } },
        appointment: { include: {
          vehicle: { select: { make: true, model: true, registrationNo: true } }, diagnosis: true, repair: { select: { stage: true } },
          customer: { include: { user: USER } }, technician: { include: { user: USER } },
        } },
      },
    });
  }

  async ownStock(dealershipId: string, partId: string) {
    return (await this.db.inventoryItem.findUnique({ where: { dealershipId_partId: { dealershipId, partId } } }))?.quantity ?? 0;
  }

  async holding(partId: string) {
    const rows = await this.orders.holding(partId);
    return Promise.all(rows.map(async (r) => ({ warehouseId: r.warehouseId, name: r.warehouse.name, free: await this.orders.free(r.warehouseId, partId) })));
  }

  /** Takes the new stock first, then gives the old back. Returns false, changing nothing, if the new stock is gone. */
  move(requestId: string, to: NewSource) {
    return this.db.$transaction(async (tx) => {
      const old = await tx.partReservation.findUnique({ where: { partRequestId: requestId } });
      if (!old || old.releasedAt) return false;
      const { partId, quantity, dealershipId } = old;
      const less = { quantity: { decrement: quantity } };
      const enough = { partId, quantity: { gte: quantity } };
      const taken = to.warehouseId
        ? await tx.warehouseStock.updateMany({ where: { ...enough, warehouseId: to.warehouseId }, data: less })
        : await tx.inventoryItem.updateMany({ where: { ...enough, dealershipId }, data: less });
      if (!taken.count) return false;
      const more = { quantity: { increment: quantity } };
      if (old.warehouseId) await tx.warehouseStock.updateMany({ where: { warehouseId: old.warehouseId, partId }, data: more });
      else await tx.inventoryItem.updateMany({ where: { dealershipId, partId }, data: more });
      await tx.partReservation.update({ where: { id: old.id }, data: to });
      return true;
    }, { timeout: 30_000, maxWait: 15_000 });
  }

  async delay(requestId: string, expectedAt: Date) {
    await this.db.partReservation.update({ where: { partRequestId: requestId }, data: { expectedAt } });
  }

  async reschedule(appointmentId: string, from: Date, data: Prisma.AppointmentUncheckedUpdateManyInput) {
    const { count } = await this.db.appointment.updateMany({
      where: { id: appointmentId, slotStart: from, status: { notIn: ['CANCELLED', 'COMPLETED'] } }, data,
    });
    return count > 0;
  }

  saveRun(run: { appointmentId: string; status: 'COMPLETED' | 'AWAITING_APPROVAL'; steps: LogStep[]; disruptionId?: string }) {
    return this.runs.createRun({ trigger: TRIGGER, ...run, totalMs: run.steps.reduce((sum, s) => sum + s.durationMs, 0) });
  }

  /** Marks a waiting proposal as taken, so two approvals cannot both act. */
  async claimRun(runId: string) {
    const { count } = await this.db.agentRun.updateMany({ where: { id: runId, trigger: TRIGGER, status: 'AWAITING_APPROVAL' }, data: { status: 'COMPLETED' } });
    if (!count) return null;
    const [logs, run] = await Promise.all([this.db.agentLog.findMany({ where: { runId } }), this.db.agentRun.findUnique({ where: { id: runId }, select: { disruptionId: true } })]);
    const proposal = logs.map((l) => (l.output as { proposal?: Proposal } | null)?.proposal).find(Boolean);
    return proposal ? { proposal, disruptionId: run?.disruptionId ?? undefined } : null;
  }

  // ---- the late part as a disruption, and the approvals it raises ------------------------------------------------

  async openDelay(appointmentId: string, payload: Record<string, unknown>) {
    return (await this.runs.createDisruption({ appointmentId, type: 'PARTS_DELAY', status: 'OPEN', payload: payload as Prisma.InputJsonValue })).id;
  }

  async settleDelay(id: string, status: string) {
    await this.runs.updateDisruption(id, { status, ...(status === 'RESOLVED' ? { resolvedAt: new Date() } : {}) });
  }

  async askApproval(data: { kind: 'PART_TRANSFER' | 'ESCALATION'; title: string; appointmentId: string; disruptionId?: string; payload: Record<string, unknown> }) {
    await this.runs.createApproval({ ...data, confidence: 0, payload: data.payload as Prisma.InputJsonValue });
  }

  /** The proposal was decided on the visit's page instead of in the queue: the queue item follows. */
  async closeApproval(runId: string, status: 'APPROVED' | 'REJECTED') {
    await this.db.approval.updateMany({ where: { status: 'PENDING', payload: { path: ['runId'], equals: runId } }, data: { status, decidedAt: new Date() } });
  }

  admins() {
    return this.db.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true, name: true, email: true, language: true } });
  }
}
