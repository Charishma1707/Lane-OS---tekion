import type { AgentRunStatus, ApprovalKind, DisruptionType, Prisma, PrismaClient, RepairStage } from '@prisma/client';
import type { LogStep } from '../types/ai';

/** Write side of the AI workflows: runs, disruptions, approvals, bookings and stock. */
export class WorkflowRepository {
  constructor(private readonly db: PrismaClient) {}

  // ---- agent runs and logs --------------------------------------------------------------------------

  createRun(data: { trigger: string; status: AgentRunStatus; appointmentId?: string; disruptionId?: string; complaintId?: string; steps: LogStep[]; totalMs: number }) {
    const now = new Date();
    return this.db.agentRun.create({
      data: {
        trigger: data.trigger, status: data.status, appointmentId: data.appointmentId, disruptionId: data.disruptionId, complaintId: data.complaintId,
        startedAt: new Date(now.getTime() - data.totalMs), endedAt: data.status === 'AWAITING_APPROVAL' ? null : now, durationMs: data.totalMs,
        logs: {
          create: data.steps.map((s, i) => ({
            agent: s.agent, step: s.step, durationMs: s.durationMs,
            input: (s.input ?? undefined) as Prisma.InputJsonValue | undefined,
            // The human summary must win over any `summary` key inside the agent's raw output.
            output: { ...(s.output ?? {}), summary: s.summary } as Prisma.InputJsonValue,
            createdAt: new Date(now.getTime() - data.totalMs + i),
          })),
        },
      },
    });
  }

  // ---- disruptions and approvals ------------------------------------------------------------------

  createDisruption(data: { appointmentId: string; type: DisruptionType; payload: Prisma.InputJsonValue; status: string }) {
    return this.db.disruption.create({ data });
  }

  updateDisruption(id: string, data: { status: string; resolvedAt?: Date }) {
    return this.db.disruption.update({ where: { id }, data });
  }

  /** The customer answered: every disruption of this visit that was waiting on them is settled. */
  resolveCustomerDisruptions(appointmentId: string, resolvedAt: Date) {
    return this.db.disruption.updateMany({ where: { appointmentId, status: 'AWAITING_CUSTOMER' }, data: { status: 'RESOLVED', resolvedAt } });
  }

  createApproval(data: { kind: ApprovalKind; title: string; payload: Prisma.InputJsonValue; confidence: number; appointmentId: string; disruptionId?: string }) {
    return this.db.approval.create({ data });
  }

  // ---- parts and stock ----------------------------------------------------------------------------------

  technicianUser(technicianId: string) {
    return this.db.technician.findUnique({ where: { id: technicianId }, select: { user: { select: { id: true, email: true } } } });
  }

  // ---- repairs --------------------------------------------------------------------------------------------

  findRepairByAppointment(appointmentId: string) {
    return this.db.repair.findUnique({ where: { appointmentId }, include: { appointment: { include: { customer: { include: { user: true } }, diagnosis: true, vehicle: true, partRequests: true, services: true } } } });
  }

  async advanceRepair(repairId: string, stage: RepairStage, note: string) {
    return this.db.$transaction([
      this.db.repair.update({ where: { id: repairId }, data: { stage } }),
      this.db.repairEvent.create({ data: { repairId, stage, note } }),
    ]);
  }

  addRepairMedia(data: { repairId: string; url: string; storageKey: string; kind: string; caption?: string }) {
    return this.db.repairImage.create({ data });
  }

  // ---- bookings ----------------------------------------------------------------------------------------------

  /** Creates the appointment together with its repair timeline, so a booking is never half-saved. */
  createBooking(data: Prisma.AppointmentUncheckedCreateInput, firstEventNote: string) {
    return this.db.appointment.create({
      data: {
        ...data,
        repair: { create: { stage: 'VEHICLE_RECEIVED', events: { create: { stage: 'VEHICLE_RECEIVED', note: firstEventNote } } } },
      },
    });
  }

  completeAppointment(appointmentId: string, lines: Prisma.InputJsonValue, totalInr: number) {
    return this.db.$transaction([
      this.db.appointment.update({ where: { id: appointmentId }, data: { status: 'COMPLETED' } }),
      this.db.invoice.upsert({ where: { appointmentId }, create: { appointmentId, lines, totalInr }, update: { lines, totalInr } }),
    ]);
  }

  startAppointment(appointmentId: string) {
    return this.db.appointment.update({ where: { id: appointmentId }, data: { status: 'IN_PROGRESS' } });
  }
}
