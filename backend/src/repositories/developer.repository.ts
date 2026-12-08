import type { PrismaClient } from '@prisma/client';

/** Read side of the developer view: workflow runs, their steps and what caused them. */
export class DeveloperRepository {
  constructor(private readonly db: PrismaClient) {}

  listRuns(take: number, trigger?: string) {
    // REPLAN matches every REPLAN:<why> run.
    return this.db.agentRun.findMany({
      where: trigger ? { trigger: trigger === 'REPLAN' ? { startsWith: 'REPLAN:' } : trigger } : {}, orderBy: { startedAt: 'desc' }, take,
      include: { _count: { select: { logs: true } }, disruption: { select: { type: true, status: true } } },
    });
  }

  /** One run with its steps, and the disruption behind it with every approval that disruption raised. */
  findRun(id: string) {
    return this.db.agentRun.findUnique({
      where: { id },
      include: {
        logs: { orderBy: { createdAt: 'asc' } },
        disruption: { include: { approvals: { select: { id: true, kind: true, status: true, title: true, createdAt: true, decidedAt: true, decidedBy: { select: { name: true } } } } } },
      },
    });
  }

  complaintContext(id: string) {
    return this.db.complaint.findUnique({
      where: { id },
      select: {
        id: true, state: true, category: true, language: true, context: true,
        vehicle: { select: { make: true, model: true, year: true, registrationNo: true } },
        messages: { orderBy: { seq: 'asc' }, select: { sender: true, kind: true, text: true, createdAt: true } },
        diagnosis: { select: { fault: true, confidence: true, confidenceBreakdown: true, severity: true, estimatedMinutes: true, estimatedCostInr: true, safetyWarning: true, explanation: true } },
      },
    });
  }

  /** Every customer's chats, newest first, for the debug panel's list. Sample complaints without a chat are left out. */
  recentChats(take: number) {
    return this.db.complaint.findMany({
      where: { messages: { some: {} } }, orderBy: { createdAt: 'desc' }, take,
      select: {
        id: true, text: true, state: true, category: true, createdAt: true,
        vehicle: { select: { make: true, model: true, registrationNo: true } },
        messages: { orderBy: { seq: 'desc' }, take: 1, select: { createdAt: true } },
        _count: { select: { messages: true } },
      },
    });
  }

  chatDetail(id: string) {
    return this.db.complaint.findUnique({
      where: { id },
      select: {
        id: true, state: true, category: true,
        vehicle: { select: { make: true, model: true, registrationNo: true } },
        messages: { orderBy: { seq: 'asc' }, select: { sender: true, kind: true, text: true, createdAt: true } },
        diagnosis: { select: { appointment: { select: { id: true } } } },
      },
    });
  }

  /** The recorded turns of one chat, oldest first. */
  chatRuns(complaintId: string) {
    return this.db.agentRun.findMany({ where: { complaintId }, orderBy: { startedAt: 'asc' }, include: { logs: { orderBy: { createdAt: 'asc' } } } });
  }

  /** The booking and replanning runs of the visit a chat led to. */
  appointmentRuns(appointmentId: string) {
    return this.db.agentRun.findMany({ where: { appointmentId }, orderBy: { startedAt: 'asc' }, include: { logs: { orderBy: { createdAt: 'asc' } } } });
  }

  appointmentContext(id: string) {
    return this.db.appointment.findUnique({
      where: { id },
      select: { id: true, serviceType: true, status: true, workState: true, slotStart: true, slotEnd: true, vehicle: { select: { make: true, model: true, registrationNo: true } } },
    });
  }
}
