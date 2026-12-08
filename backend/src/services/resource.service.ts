import type { BayStatus, TechnicianStatus } from '@prisma/client';
import { shareOfShift } from './utilization';
import { NotFoundError } from '../errors/AppError';
import type { ObservabilityRepository } from '../repositories/observability.repository';
import type { ResourceRepository } from '../repositories/resource.repository';
import type { AuthUser } from '../types/auth';
import { dateOnly } from '../utils/availability';
import { istDateKey, istDayRange, istMonthRange } from '../utils/time';
import type { Propose } from './partsAgent.service';
import type { ProposeResult } from './review.service';

interface Days { from?: string; until?: string } // YYYY-MM-DD in IST; without them, today only
export interface Replanned { appointmentId: string; result: ProposeResult }

/** Technician and bay management for the dealer portal. Leave and maintenance move the visits booked on those days. */
export class ResourceService {
  constructor(
    private readonly resources: ResourceRepository,
    private readonly audit: ObservabilityRepository,
    private readonly propose?: Propose,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** The days asked for, whether they include today, and the moments from now to the end of the last day. */
  private span(days: Days) {
    const today = istDateKey(this.now());
    const from = days.from ?? today;
    const until = days.until ?? from;
    const start = istDayRange(new Date(`${from}T12:00:00+05:30`)).start;
    const end = istDayRange(new Date(`${until}T12:00:00+05:30`)).end;
    return { from: dateOnly(from), until: dateOnly(until), coversToday: from <= today && today <= until, start: start > this.now() ? start : this.now(), end };
  }

  /** Each visit not yet started in that time gets the next free time, one after another so each sees the last. */
  private async replan(where: { technicianId: string } | { bayId: string }, start: Date, end: Date, kind: 'TECHNICIAN_LEAVE' | 'BAY_MAINTENANCE') {
    const replanned: Replanned[] = [];
    if (!this.propose || end <= start) return replanned;
    for (const job of await this.resources.upcomingJobs(where, start, end)) {
      const result = await this.propose(job.id, { preferred: job.slotStart, reason: { kind } })
        .catch((error: Error) => { console.error('Could not give a visit a new time:', error.message); return 'UNCHANGED' as const; });
      replanned.push({ appointmentId: job.id, result });
    }
    return replanned;
  }

  /** Each technician with today's jobs and the share of today's shift that is booked, measured from those jobs. */
  async listTechnicians(dealershipId: string) {
    const range = istDayRange();
    const [technicians, booked] = await Promise.all([this.resources.listTechnicians(dealershipId, range), this.resources.bookedJobs(dealershipId, range)]);
    return technicians.map(({ utilization: _stored, ...t }) => ({ ...t, utilization: shareOfShift(t, booked.filter((b) => b.technicianId === t.id)) }));
  }

  async updateTechnician(actor: AuthUser, id: string, input: { status?: TechnicianStatus; skills?: string[] } & Days) {
    if (!(await this.resources.findTechnician(id))) throw new NotFoundError('Technician');
    const { status, skills, from, until } = input;
    const leave = status === 'ON_LEAVE' ? this.span({ from, until }) : null;
    const data = {
      ...(skills ? { skills } : {}),
      // Leave that starts on a later day keeps today's status; the days alone keep them off the plan then.
      ...(leave ? { ...(leave.coversToday ? { status } : {}), leaveFrom: leave.from, leaveUntil: leave.until } : {}),
      ...(status === 'ON_SHIFT' ? { status, leaveFrom: null, leaveUntil: null } : {}),
    };
    const updated = await this.resources.updateTechnician(id, data);
    await this.audit.createAuditLog({ userId: actor.id, action: 'TECHNICIAN_UPDATED', entity: 'Technician', entityId: id, detail: { ...input } });
    const replanned = leave ? await this.replan({ technicianId: id }, leave.start, leave.end, 'TECHNICIAN_LEAVE') : [];
    return { ...updated, replanned };
  }

  /** Without a day: the live board for today. With one: everything that was or is booked on it. */
  listBays(dealershipId: string, date?: string) {
    const day = istDayRange(date ? new Date(`${date}T12:00:00+05:30`) : new Date());
    return this.resources.listBays(dealershipId, day, date ? ['CANCELLED'] : undefined);
  }

  /** Each day of a month: its jobs, how those customers came, and what needs attention. Empty days are left out. */
  async calendar(dealershipId: string, month: string) {
    const days = new Map<string, { date: string; jobs: number; online: number; walkIns: number; waiting: number; delayed: number }>();
    for (const { slotStart, source, status } of await this.resources.jobSlots(dealershipId, istMonthRange(month))) {
      const date = istDateKey(slotStart);
      const day = days.get(date) ?? { date, jobs: 0, online: 0, walkIns: 0, waiting: 0, delayed: 0 };
      day.jobs += 1;
      day[source === 'WALK_IN' ? 'walkIns' : 'online'] += 1;
      if (status === 'PENDING') day.waiting += 1;
      if (status === 'DELAYED') day.delayed += 1;
      days.set(date, day);
    }
    return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  async updateBay(actor: AuthUser, id: string, input: { status: BayStatus } & Days) {
    if (!(await this.resources.findBay(id))) throw new NotFoundError('Service bay');
    const { status, from, until } = input;
    const out = status === 'MAINTENANCE' ? this.span({ from, until }) : null;
    const data = out
      ? { ...(out.coversToday ? { status } : {}), maintenanceFrom: out.from, maintenanceUntil: out.until }
      : { status, maintenanceFrom: null, maintenanceUntil: null };
    const updated = await this.resources.updateBay(id, data);
    await this.audit.createAuditLog({ userId: actor.id, action: 'BAY_UPDATED', entity: 'ServiceBay', entityId: id, detail: { ...input } });
    const replanned = out ? await this.replan({ bayId: id }, out.start, out.end, 'BAY_MAINTENANCE') : [];
    return { ...updated, replanned };
  }
}
