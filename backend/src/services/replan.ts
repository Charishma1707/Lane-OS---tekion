import { randomUUID } from 'node:crypto';
import { UpstreamError } from '../errors/AppError';
import type { AiClient } from '../interfaces/aiClient';
import type { LogStep, TwinJob } from '../types/ai';
import { istDayRange } from '../utils/time';
import { restrictTo } from './chosenTechnician';
import { currentMinuteOfDay } from './workflow/clock';
import { TwinSnapshotBuilder } from './workflow/twinSnapshotBuilder';

const DAYS_TO_TRY = 7;
const DAY_MS = 86_400_000;

export interface PlaceRequest {
  appointmentId: string; dealershipId: string; serviceType: string; skill: string; bayKind: string; durationMin: number;
  severity: string; confidence: number | null; customer: { name: string; language: string }; vehicleLabel: string;
  preferred: Date; // the earliest moment the visit should start
  technicianId?: string; // the customer's choice, kept whenever possible
  anySkill?: boolean; // a check-up, which any technician can do
}

export interface Placed { technicianId: string; bayId: string; slotStart: Date; slotEnd: Date; etaExplanation: unknown }

/**
 * Collects the agents' steps while a job is placed again, so the caller can record the whole run (event, every day
 * the scheduler tried, the result and what the customer was told) once it knows how it ended.
 */
export class ReplanTrace {
  readonly steps: LogStep[] = [];
  /** Recorded as REPLAN:<why>, so the developer view can list every re-plan together and still show why each ran. */
  readonly trigger: string;
  private readonly started = Date.now();

  constructor(why: string, readonly event: string, input?: Record<string, unknown>) {
    this.trigger = `REPLAN:${why}`;
    this.steps.push({ agent: 'Event', step: 'received', summary: event, durationMs: 0, input: { why, ...input } });
  }

  add(step: LogStep) { this.steps.push(step); }
  get totalMs() { return Math.max(Date.now() - this.started, this.steps.reduce((sum, s) => sum + s.durationMs, 0)); }
}

const dayLabel = (date: Date) => new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }).format(date);

/** Finds a technician, bay and time for a job that already exists: the wanted day first, then the days after it. */
export class Replanner {
  constructor(private readonly builder: TwinSnapshotBuilder, private readonly ai: AiClient, private readonly now: () => Date = () => new Date()) {}

  async place(request: PlaceRequest, trace?: ReplanTrace): Promise<Placed | null> {
    if (request.technicianId) {
      const kept = await this.search(request, request.technicianId, trace);
      if (kept) return kept;
      trace?.add({ agent: 'Scheduler', step: 'chosen technician full', summary: 'The technician the customer chose has no free time in the next seven days, so anyone with the skill is tried.', durationMs: 0 });
    }
    const placed = await this.search(request, undefined, trace);
    trace?.add(placed
      ? { agent: 'Scheduler', step: 'placed', summary: `New time found: ${dayLabel(placed.slotStart)}.`, durationMs: 0, output: { ...placed } }
      : { agent: 'Scheduler', step: 'no time', summary: 'No technician and bay are free in the next seven days.', durationMs: 0 });
    return placed;
  }

  private async search(request: PlaceRequest, only?: string, trace?: ReplanTrace): Promise<Placed | null> {
    const now = this.now();
    const base = request.preferred > now ? request.preferred : now;
    const firstDay = istDayRange(base).start.getTime();
    const today = istDayRange(now).start.getTime();
    // The parts are handled by the review itself, so the plan only needs a person, a bay and a time.
    const job: TwinJob = {
      appointmentId: randomUUID(), label: request.serviceType, customerName: request.customer.name, language: request.customer.language, vehicleLabel: request.vehicleLabel,
      skill: request.skill, bayKind: request.bayKind, durationMin: request.durationMin, status: 'PENDING', techId: null, bayId: null,
      startMin: null, endMin: null, partIds: [], partsReadyMin: null, promisedEndMin: null, severity: request.severity, diagnosisConfidence: request.confidence,
    };

    for (let offset = 0; offset < DAYS_TO_TRY; offset += 1) {
      const day = istDayRange(new Date(firstDay + offset * DAY_MS + DAY_MS / 2));
      const nowMin = day.start.getTime() === today ? currentMinuteOfDay(now) : 0;
      const { snapshot, window } = await this.builder.build(request.dealershipId, day, nowMin, []);
      if (only) {
        const technician = snapshot.technicians.find((t) => t.id === only);
        if (!technician?.available || (!request.anySkill && !technician.skills.includes(request.skill))) return null;
      }
      const others = { ...snapshot, jobs: snapshot.jobs.filter((other) => other.appointmentId !== request.appointmentId) };
      const planning = only ? restrictTo(others, job, only) : { job, snapshot: others };
      const wanted = offset === 0 ? Math.round((base.getTime() - day.start.getTime()) / 60_000) : 0;
      const response = await this.ai.runBooking({
        ...planning, preferredStartMin: wanted > 0 ? wanted : undefined, customer: request.customer,
      });
      if (response.status === 'FAILED') {
        trace?.add({ agent: 'Scheduler', step: 'failed', summary: `Scheduling failed: ${response.error ?? 'unknown error'}`, durationMs: response.totalMs ?? 0 });
        throw new UpstreamError('Scheduling failed', { error: response.error });
      }
      const { decision } = response;
      if (trace) {
        const found = decision?.primary?.after ? 'a free time' : 'no free time';
        trace.add({ agent: 'Scheduler', step: `try ${dayLabel(day.start)}`, summary: `Tried ${dayLabel(day.start)}${only ? ' with the chosen technician' : ''}: ${found}.`, durationMs: 0, input: { day: day.start.toISOString(), onlyTechnician: only ?? null } });
        for (const step of response.steps ?? []) trace.add(step);
      }
      const placement = decision?.primary?.after;
      if (decision && placement) {
        return {
          technicianId: placement.techId, bayId: placement.bayId,
          slotStart: TwinSnapshotBuilder.dateAt(placement.startMin, window), slotEnd: TwinSnapshotBuilder.dateAt(placement.endMin, window),
          etaExplanation: { summary: decision.summary, explanation: decision.explanation, solver: decision.solver, chosenPart: null, confidence: decision.confidence, preferences: !only },
        };
      }
    }
    return null;
  }
}
