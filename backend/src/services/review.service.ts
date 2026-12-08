import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../errors/AppError';
import type { ReviewRepository } from '../repositories/review.repository';
import type { AuthUser } from '../types/auth';
import { istDateKey, istDayRange } from '../utils/time';
import { assertCanAccessCustomer, isStaff } from './access';
import type { PartSourcingService } from './partSourcing.service';
import type { AgentRunStatus, DisruptionType } from '@prisma/client';
import type { WorkflowRepository } from '../repositories/workflow.repository';
import { traceData } from '../utils/traceClean';
import { type Placed, type Replanner, ReplanTrace } from './replan';
import { changeMessage, type ChangeKind, type ChangeReason, confirmedMessages, detailOf, type Job, partsKey, placeRequest, planFields, reasonText, type ReviewDetail, when } from './review.helpers';
import { extrasPrice } from './serviceLines';

/** Where re-plans are recorded: the run with every agent step, and a disruption row for events outside the visit. */
export type ReplanStore = Pick<WorkflowRepository, 'createRun' | 'createDisruption' | 'updateDisruption' | 'createApproval'> &
  Partial<Pick<WorkflowRepository, 'resolveCustomerDisruptions'>>;

/** Changes that come from outside the customer's visit are disruptions; the rest are ordinary edits. */
const DISRUPTION_OF: Partial<Record<ChangeKind, DisruptionType>> = {
  PART_LATE: 'PARTS_DELAY', PART_DELAYED: 'PARTS_DELAY', TECHNICIAN_LEAVE: 'TECH_UNAVAILABLE', BAY_MAINTENANCE: 'BAY_UNAVAILABLE',
};

/** Handling margin on parts when a review prices them (the starting price shown before the visit is labour only). */
const PARTS_MARKUP = 1.1;
const NO_TIME = 'There is no free time in the next seven days. Please ask the service desk to help.';

export interface ReviewInput {
  fault?: string;
  parts?: { partId: string; quantity: number }[];
  minutes?: number;
  severity?: 'LOW' | 'MEDIUM' | 'HIGH';
  note?: string;
}

export type { ChangeReason, ReviewDetail } from './review.helpers';
export type ProposeResult = 'ASKED' | 'MOVED' | 'NO_TIME' | 'UNCHANGED';

const minutesOf = (job: Job) => Math.round((job.slotEnd.getTime() - job.slotStart.getTime()) / 60_000);
const carOf = (job: Job) => `${job.vehicle.make} ${job.vehicle.model}`;

type Person = { id: string; email: string; language: string };
export type Tell = (user: Person, title: string, body: string) => Promise<void>;

/**
 * A booking is only a proposal until a technician (or the admin) has checked it. The job's state lives on the
 * appointment, and each event (checked, answered by the customer, part arrived) moves it on exactly once.
 */
export class ReviewService {
  constructor(
    private readonly repo: ReviewRepository,
    private readonly replanner: Pick<Replanner, 'place'>,
    private readonly sourcing: Pick<PartSourcingService, 'source' | 'decide'>,
    private readonly tell: Tell,
    private readonly now: () => Date = () => new Date(),
    private readonly runs?: ReplanStore,
  ) {}

  /** Saves the run of one re-plan with how it ended. Recording never fails the person's request. */
  private async record(job: Job, trace: ReplanTrace, outcome: string, extra: { status?: AgentRunStatus; disruptionId?: string; output?: Record<string, unknown> } = {}) {
    if (!this.runs) return;
    trace.add({ agent: 'Outcome', step: 'applied', summary: outcome, durationMs: 0, output: extra.output });
    try {
      await this.runs.createRun({
        trigger: trace.trigger, status: extra.status ?? 'COMPLETED', appointmentId: job.id, disruptionId: extra.disruptionId, totalMs: trace.totalMs,
        steps: trace.steps.map((s) => ({ ...s, input: traceData(s.input), output: traceData(s.output) })),
      });
    } catch (error) {
      console.error(`Could not record a ${trace.trigger} run:`, (error as Error).message);
    }
  }

  private visitFacts(job: Job) {
    return { appointmentId: job.id, serviceType: job.serviceType, vehicle: carOf(job), customer: job.customer.user.name, slotStart: job.slotStart.toISOString(), technicianId: job.technicianId };
  }

  /** What the review screen shows and offers: today's finding, and the faults and parts from the database. */
  async options(actor: AuthUser, id: string) {
    const job = await this.forReviewer(actor, id);
    const diagnosis = this.diagnosisOf(job);
    const [services, compatible] = await Promise.all([this.repo.activeServices(), this.repo.compatibleParts(job.vehicle.model)]);
    const parts = compatible.map((p) => ({ id: p.id, name: p.name, priceInr: p.unitPriceInr }));
    for (const p of diagnosis.parts) if (!parts.some((x) => x.id === p.partId)) parts.push({ id: p.partId, name: p.part.name, priceInr: p.part.unitPriceInr });
    return {
      workState: job.workState,
      current: {
        fault: diagnosis.fault, severity: diagnosis.severity, minutes: diagnosis.estimatedMinutes, costInr: diagnosis.estimatedCostInr,
        parts: diagnosis.parts.map((p) => ({ partId: p.partId, quantity: p.quantity, name: p.part.name })),
      },
      faults: services.map((s) => ({ fault: s.fault, serviceType: s.name, minutes: s.durationMin })),
      parts,
    };
  }

  /** Approve as it is (empty input) or correct it. A correction is re-planned; nobody picks a time by hand. */
  async review(actor: AuthUser, id: string, input: ReviewInput) {
    const job = await this.forReviewer(actor, id);
    if (job.workState !== 'AWAITING_REVIEW' || job.status === 'CANCELLED') throw new ConflictError('This job has already been checked');
    const diagnosis = this.diagnosisOf(job);
    const before = diagnosis.parts.map((p) => ({ partId: p.partId, quantity: p.quantity }));

    const fault = input.fault ?? diagnosis.fault;
    const parts = input.parts ?? before;
    const minutes = input.minutes ?? diagnosis.estimatedMinutes;
    const severity = input.severity ?? diagnosis.severity;
    const faultChanged = fault !== diagnosis.fault;
    const partsChanged = partsKey(parts) !== partsKey(before);
    const corrected = faultChanged || partsChanged || minutes !== diagnosis.estimatedMinutes || severity !== diagnosis.severity;

    const service = await this.repo.service(fault);
    if (faultChanged && !service) throw new BadRequestError('Choose a fault from the list');
    const serviceType = faultChanged ? service!.name : job.serviceType;

    let costInr = diagnosis.estimatedCostInr;
    let needed = ''; // the parts the technician chose, named for the customer
    if (faultChanged || partsChanged) {
      if (!service) throw new BadRequestError('This service has no price yet, so its parts cannot be changed');
      const fitting = await this.repo.compatibleParts(job.vehicle.model);
      const prices = new Map(fitting.map((p) => [p.id, p.unitPriceInr]));
      const names = new Map([...diagnosis.parts.map((p) => [p.partId, p.part.name] as const), ...fitting.map((p) => [p.id, p.name] as const)]);
      if (partsChanged && parts.length) needed = ` Parts needed: ${parts.map((p) => `${p.quantity} x ${names.get(p.partId)}`).join(', ')}.`;
      for (const p of diagnosis.parts) if (!prices.has(p.partId)) prices.set(p.partId, p.part.unitPriceInr);
      if (parts.some((p) => !prices.has(p.partId))) throw new BadRequestError('Choose parts that fit this car');
      // The other services in the visit keep their price; only the main one is worked out again.
      costInr = service.laborInr + Math.round(parts.reduce((sum, p) => sum + prices.get(p.partId)! * p.quantity, 0) * PARTS_MARKUP) + extrasPrice(job.services ?? []);
    }

    let placed: Placed | null = null;
    let trace: ReplanTrace | undefined;
    if (corrected || job.slotStart < this.now()) {
      trace = new ReplanTrace('TECHNICIAN_REVIEW', corrected
        ? `The technician corrected the job: ${fault}, ${minutes} min, ${severity.toLowerCase()} severity${partsChanged ? ', parts changed' : ''}.`
        : 'The technician checked the job after its booked time had passed, so it needs a new time.', { ...this.visitFacts(job), before: { fault: diagnosis.fault, minutes: diagnosis.estimatedMinutes, severity: diagnosis.severity, parts: before }, after: { fault, minutes, severity, parts } });
      placed = await this.replanner.place(placeRequest(job, { serviceType, durationMin: minutes, severity, service, preferred: job.slotStart }), trace);
      if (!placed) {
        await this.record(job, trace, 'No free time in the next seven days; the technician was asked to talk to the service desk.', { status: 'FAILED' });
        throw new BadRequestError(NO_TIME);
      }
    }
    const slotStart = placed?.slotStart ?? job.slotStart;
    const needsCustomer = istDateKey(slotStart) !== istDateKey(job.slotStart) || costInr > diagnosis.estimatedCostInr;

    const note = input.note?.trim() || undefined;
    const chosen = detailOf(job).chosenTechnicianId;
    const detail: ReviewDetail = {
      ...(chosen ? { chosenTechnicianId: chosen } : {}),
      ...(note ? { note } : {}),
      ...(corrected ? { original: { fault: diagnosis.fault, severity: diagnosis.severity, minutes: diagnosis.estimatedMinutes, costInr: diagnosis.estimatedCostInr, parts: before } } : {}),
      ...(needsCustomer ? { change: { fromStart: job.slotStart.toISOString(), toStart: slotStart.toISOString(), fromCostInr: diagnosis.estimatedCostInr, toCostInr: costInr } } : {}),
    };
    const saved = await this.repo.transition(
      id, 'AWAITING_REVIEW',
      {
        workState: needsCustomer ? 'AWAITING_CUSTOMER' : 'SCHEDULED', reviewedById: actor.id, reviewedAt: this.now(), reviewDetail: detail as never,
        serviceType, ...planFields(placed),
      },
      corrected ? {
        id: diagnosis.id, parts,
        data: {
          fault, severity, estimatedMinutes: minutes, estimatedCostInr: costInr,
          ...(faultChanged || partsChanged ? { explanation: note ? `Checked by our technician: ${note}` : 'Checked and updated by our technician.' } : {}),
        },
      } : undefined,
    );
    if (!saved) throw new ConflictError('This job has already been checked');

    if (placed && job.technicianId !== placed.technicianId) {
      await this.tellTechnician(id, 'New job assigned', `${serviceType} for ${job.vehicle.make} ${job.vehicle.model}, ${when(slotStart)}.`);
    }
    await this.tellIfMoved(job, placed, serviceType);
    if (needsCustomer) {
      this.askCustomer(job, serviceType, job.slotStart, slotStart, diagnosis.estimatedCostInr, costInr, note, needed);
      if (trace) await this.record(job, trace, `The customer was asked to accept ${when(slotStart)} at ${costInr} INR (was ${when(job.slotStart)}, ${diagnosis.estimatedCostInr} INR).`, { output: { workState: 'AWAITING_CUSTOMER', slotStart, costInr } });
      return { workState: 'AWAITING_CUSTOMER' as const };
    }
    if (trace) await this.record(job, trace, `Saved at ${when(slotStart)}; the customer needs no new answer.`, { output: { workState: 'SCHEDULED', slotStart, costInr } });
    return { workState: await this.finalise(id, actor.id) };
  }

  /**
   * The customer (or the admin for them) answers a changed visit: accept it, or name another day. A booked visit that
   * has not started can also be moved to another day at any time. Cancelling is the normal cancel.
   */
  async customerDecision(actor: AuthUser, id: string, input: { date?: string }) {
    const job = await this.require(id);
    assertCanAccessCustomer(actor, job.customerId);
    if (job.status === 'CANCELLED') throw new ConflictError('There is nothing waiting for your answer');
    if (job.workState !== 'AWAITING_CUSTOMER') return this.rebook(job, input.date);

    let placed: Placed | null = null;
    let trace: ReplanTrace | undefined;
    const preferred = input.date ? istDayRange(new Date(`${input.date}T12:00:00+05:30`)).start : job.slotStart;
    if (input.date || job.slotStart < this.now()) {
      trace = new ReplanTrace('CUSTOMER_REBOOK', input.date ? `The customer asked for another day: ${input.date}.` : 'The customer accepted, but the held time had passed, so a new time is needed.', { ...this.visitFacts(job), asked: input.date ?? null });
      placed = await this.planAgain(job, preferred, trace);
      if (!placed) {
        await this.record(job, trace, 'No free time in the next seven days; the customer was told to call the service desk.', { status: 'FAILED' });
        throw new BadRequestError(NO_TIME);
      }
    }
    const slotStart = placed?.slotStart ?? job.slotStart;
    const detail = detailOf(job);

    // Not the day they asked for (or the held one has passed): show the new proposal and ask again.
    if (istDateKey(slotStart) !== (input.date ?? istDateKey(job.slotStart))) {
      const cost = job.diagnosis?.estimatedCostInr ?? 0;
      const reason: ChangeReason | undefined = input.date ? { kind: 'CUSTOMER_REBOOK', asked: input.date } : detail.change?.reason;
      const change = {
        ...detail.change, fromStart: job.slotStart.toISOString(), toStart: slotStart.toISOString(),
        fromCostInr: detail.change?.fromCostInr ?? cost, toCostInr: cost, ...(reason ? { reason } : {}),
      };
      const moved = await this.repo.transition(id, 'AWAITING_CUSTOMER', { reviewDetail: { ...detail, change } as never, ...planFields(placed) });
      if (!moved) throw new ConflictError('There is nothing waiting for your answer');
      await this.tellIfMoved(job, placed, job.serviceType);
      this.askCustomer(job, job.serviceType, job.slotStart, slotStart, change.fromCostInr, change.toCostInr, reason ? reasonText(reason) : detail.note);
      if (trace) await this.record(job, trace, `That day is full; the customer was offered ${when(slotStart)} instead.`, { output: { workState: 'AWAITING_CUSTOMER', slotStart, customerMessage: reason ? reasonText(reason) : null } });
      return { workState: 'AWAITING_CUSTOMER' as const };
    }
    if (trace) await this.record(job, trace, input.date ? `Moved to ${when(slotStart)} as the customer asked.` : `The customer accepted; the visit now starts ${when(slotStart)}.`, { output: { slotStart } });

    // A time we proposed: go back to where the visit was. The parts were already handled then.
    const back = detail.change?.returnTo;
    if (back) {
      if (!(await this.repo.transition(id, 'AWAITING_CUSTOMER', { workState: back as never, ...planFields(placed) }))) {
        throw new ConflictError('There is nothing waiting for your answer');
      }
      await this.tellIfMoved(job, placed, job.serviceType);
      await this.customerAnswered(id);
      const now = await this.require(id);
      if (back === 'SCHEDULED') this.confirmed(now);
      else await this.tellTechnician(id, 'Visit time agreed', `${job.serviceType} for ${carOf(job)}: the customer accepted ${when(now.slotStart)}.`);
      return { workState: back as 'SCHEDULED' };
    }

    const saved = await this.repo.transition(id, 'AWAITING_CUSTOMER', { workState: 'SCHEDULED', ...planFields(placed) });
    if (!saved) throw new ConflictError('There is nothing waiting for your answer');
    await this.tellIfMoved(job, placed, job.serviceType);
    await this.customerAnswered(id);
    return { workState: await this.finalise(id, job.reviewedById ?? actor.id) };
  }

  /** The customer moves a booked visit that has not started to another day. The day asked for, or the nearest one. */
  private async rebook(job: Job, date?: string) {
    if (!date) throw new ConflictError('There is nothing waiting for your answer');
    if (!['PENDING', 'CONFIRMED', 'DELAYED'].includes(job.status) || job.slotStart <= this.now()) {
      throw new ConflictError('This visit has already started, so its day cannot be changed here. Please call the service desk.');
    }
    const trace = new ReplanTrace('CUSTOMER_REBOOK', `The customer asked to move the visit to ${date}.`, { ...this.visitFacts(job), asked: date });
    const placed = await this.planAgain(job, istDayRange(new Date(`${date}T12:00:00+05:30`)).start, trace);
    if (!placed) {
      await this.record(job, trace, 'No free time in the next seven days; the customer was told to call the service desk.', { status: 'FAILED' });
      throw new BadRequestError(NO_TIME);
    }
    if (istDateKey(placed.slotStart) !== date) {
      await this.offer(job, placed, { kind: 'CUSTOMER_REBOOK', asked: date });
      await this.record(job, trace, `That day is full; the customer was offered ${when(placed.slotStart)} instead.`, { output: { workState: 'AWAITING_CUSTOMER', slotStart: placed.slotStart } });
      return { workState: 'AWAITING_CUSTOMER' as const };
    }
    if (!(await this.repo.reschedule(job.id, job.slotStart, planFields(placed)))) throw new ConflictError('This visit changed meanwhile. Please try again.');
    await this.record(job, trace, `Moved to ${when(placed.slotStart)} as the customer asked.`, { output: { slotStart: placed.slotStart, technicianId: placed.technicianId } });
    this.notify(job.customer.user, 'Your visit has a new time', `Your ${job.serviceType} is now booked for ${when(placed.slotStart)}.`);
    await this.tellTechnicians(job, placed, `${job.serviceType} for ${carOf(job)} was moved by the customer to ${when(placed.slotStart)}.`);
    return { workState: (job.workState ?? 'SCHEDULED') as 'SCHEDULED' };
  }

  /**
   * Something outside the customer's hands changed their visit: a part, a bay or a technician. Finds the next free
   * time from `preferred`. A new time waits for the customer's yes or another day; a new technician or bay at the same
   * time is simply saved. The admin is asked when nothing is free in the next seven days.
   */
  async propose(id: string, input: { preferred: Date; reason: ChangeReason }): Promise<ProposeResult> {
    const job = await this.require(id);
    if (job.status === 'CANCELLED' || job.status === 'COMPLETED') return 'UNCHANGED';
    const reason = reasonText(input.reason);
    const trace = new ReplanTrace(input.reason.kind, reason, { ...this.visitFacts(job), reason: input.reason, preferred: input.preferred.toISOString() });
    const disruptionId = await this.openDisruption(job, input.reason, reason);
    const done = async (result: ProposeResult, outcome: string, status: string, output?: Record<string, unknown>) => {
      await this.record(job, trace, outcome, { disruptionId, output: { result, ...output } });
      if (disruptionId) await this.settleDisruption(disruptionId, status);
      return result;
    };

    const placed = await this.planAgain(job, input.preferred > this.now() ? input.preferred : this.now(), trace);
    if (!placed) {
      const body = `${job.serviceType} for ${carOf(job)} on ${when(job.slotStart)}: ${reason} No free time was found in the next seven days. Please call the customer.`;
      for (const admin of await this.repo.admins()) this.notify(admin, 'A visit needs a new time', body);
      await this.escalate(job, input.reason, reason, disruptionId);
      return done('NO_TIME', 'No free time in the next seven days. The admins were told and an escalation is waiting in the approval queue.', 'AWAITING_APPROVAL', { adminMessage: body });
    }
    if (placed.slotStart.getTime() === job.slotStart.getTime()) {
      if (!(await this.repo.reschedule(job.id, job.slotStart, planFields(placed)))) return done('UNCHANGED', 'The visit changed meanwhile, so nothing was saved.', 'RESOLVED');
      let customerMessage: string | null = null;
      if (placed.technicianId !== job.technicianId) {
        const name = (await this.repo.job(id))?.technician?.user?.name ?? 'Another technician';
        customerMessage = `${name} will take care of your ${job.serviceType} at the same time, ${when(job.slotStart)}. Reason: ${reason}`;
        this.notify(job.customer.user, 'Your technician has changed', customerMessage);
      }
      await this.tellTechnicians(job, placed, `${job.serviceType} for ${carOf(job)}, ${when(placed.slotStart)}. Reason: ${reason}`);
      const what = placed.technicianId !== job.technicianId ? 'another technician' : placed.bayId !== job.bayId ? 'another bay' : 'the same technician and bay';
      return done('MOVED', `Same time kept with ${what}; saved without asking the customer.`, 'RESOLVED', { technicianId: placed.technicianId, bayId: placed.bayId, customerMessage });
    }
    if (!(await this.offer(job, placed, input.reason))) return done('UNCHANGED', 'The visit changed meanwhile, so nothing was saved.', 'RESOLVED');
    return done('ASKED', `New time ${when(placed.slotStart)} held (was ${when(job.slotStart)}); the customer was asked to accept it or pick another day.`, 'AWAITING_CUSTOMER', {
      fromStart: job.slotStart, toStart: placed.slotStart, technicianId: placed.technicianId, bayId: placed.bayId, customerMessage: reason,
    });
  }

  /** A change from outside the visit (a part, a bay, a technician) is recorded as a disruption the monitor can show. */
  private async openDisruption(job: Job, reason: ChangeReason, text: string) {
    const type = DISRUPTION_OF[reason.kind];
    if (!type || !this.runs) return undefined;
    try {
      const row = await this.runs.createDisruption({ appointmentId: job.id, type, status: 'OPEN', payload: { source: 'LIVE', kind: reason.kind, event: text, reason: { ...reason } } as never });
      return row.id;
    } catch (error) {
      console.error('Could not record a disruption:', (error as Error).message);
      return undefined;
    }
  }

  /** The customer agreed a time, so nothing about this visit waits on them any more. */
  private async customerAnswered(appointmentId: string) {
    try {
      await this.runs?.resolveCustomerDisruptions?.(appointmentId, this.now());
    } catch (error) {
      console.error('Could not settle a disruption:', (error as Error).message);
    }
  }

  private async settleDisruption(id: string, status: string) {
    try {
      await this.runs?.updateDisruption(id, { status, ...(status === 'RESOLVED' ? { resolvedAt: this.now() } : {}) });
    } catch (error) {
      console.error('Could not update a disruption:', (error as Error).message);
    }
  }

  /** Nothing is free for a week: a person must call the customer, so it waits in the approval queue with the facts. */
  private async escalate(job: Job, reason: ChangeReason, text: string, disruptionId?: string) {
    try {
      await this.runs?.createApproval({
        kind: 'ESCALATION', appointmentId: job.id, disruptionId, confidence: 0,
        title: `No free time for ${job.serviceType} (${carOf(job)}) in the next seven days`,
        payload: { workflow: 'REPLAN', reason: { ...reason }, event: text, visit: this.visitFacts(job), noTimeDays: 7 } as never,
      });
    } catch (error) {
      console.error('Could not create an escalation:', (error as Error).message);
    }
  }

  /** Holds the new time and asks the customer to accept it or pick another day. */
  private async offer(job: Job, placed: Placed, reason: ChangeReason) {
    const detail = detailOf(job);
    const cost = job.diagnosis?.estimatedCostInr ?? 0;
    const returnTo = job.workState === 'AWAITING_CUSTOMER' ? detail.change?.returnTo : (job.workState ?? 'SCHEDULED');
    const change = {
      fromStart: job.slotStart.toISOString(), toStart: placed.slotStart.toISOString(), fromCostInr: detail.change?.fromCostInr ?? cost, toCostInr: cost,
      reason, ...(returnTo ? { returnTo } : {}),
    };
    if (!(await this.repo.transition(job.id, job.workState, { workState: 'AWAITING_CUSTOMER', reviewDetail: { ...detail, change } as never, ...planFields(placed) }))) return false;
    const text = reasonText(reason);
    this.askCustomer(job, job.serviceType, job.slotStart, placed.slotStart, change.fromCostInr, change.toCostInr, text);
    await this.tellTechnicians(job, placed, `${job.serviceType} for ${carOf(job)} is proposed for ${when(placed.slotStart)}, waiting for the customer to accept. Reason: ${text}`);
    return true;
  }

  /** The technician now holding the job is told; one who lost it is told too. */
  private async tellTechnicians(job: Job, placed: Placed, body: string) {
    if (job.technicianId !== placed.technicianId && job.technician?.user) {
      this.notify(job.technician.user, 'Job moved to another technician', `${job.serviceType} for ${carOf(job)} on ${when(job.slotStart)} is no longer yours.`);
    }
    await this.tellTechnician(job.id, job.technicianId === placed.technicianId ? 'Job time changed' : 'New job assigned', body);
  }

  /** The same job, placed again from a moment: its own length, skill and the technician the customer chose. */
  private async planAgain(job: Job, preferred: Date, trace?: ReplanTrace) {
    const diagnosis = job.diagnosis;
    const service = diagnosis ? await this.repo.service(diagnosis.fault) : null;
    return this.replanner.place(placeRequest(job, {
      serviceType: job.serviceType, durationMin: diagnosis?.estimatedMinutes ?? minutesOf(job), severity: diagnosis?.severity ?? 'MEDIUM', service, preferred,
    }), trace);
  }

  /** Called after the desk marks a part as arrived: once nothing is missing, the job gets its time. */
  async partArrived(id: string) {
    const job = await this.require(id);
    if (job.status === 'CANCELLED') return;
    if (job.repair?.stage === 'WAITING_FOR_PARTS' && job.workState !== 'WAITING_FOR_PARTS') return this.resume(job);
    if (job.workState !== 'WAITING_FOR_PARTS') return;
    if (job.partRequests.some((r) => r.status !== 'REJECTED' && r.status !== 'ARRIVED')) return;
    const diagnosis = this.diagnosisOf(job);

    let placed: Placed | null = null;
    let trace: ReplanTrace | undefined;
    if (job.slotStart <= this.now()) {
      trace = new ReplanTrace('PART_ARRIVED', `Every part for the job is here, but its booked time (${when(job.slotStart)}) has passed, so it needs a new time.`, this.visitFacts(job));
      const service = await this.repo.service(diagnosis.fault);
      placed = await this.replanner.place(placeRequest(job, { serviceType: job.serviceType, durationMin: diagnosis.estimatedMinutes, severity: diagnosis.severity, service, preferred: this.now() }), trace);
      if (!placed) {
        await this.record(job, trace, 'No free time in the next seven days; the job stays waiting and the desk sees it.', { status: 'FAILED' });
        return;
      }
    }
    const slotStart = placed?.slotStart ?? job.slotStart;
    if (istDateKey(slotStart) !== istDateKey(job.slotStart)) {
      const cost = diagnosis.estimatedCostInr;
      const reason: ChangeReason = { kind: 'PART_ARRIVED_LATE' };
      const change = { fromStart: job.slotStart.toISOString(), toStart: slotStart.toISOString(), fromCostInr: cost, toCostInr: cost, reason };
      const detail = { ...(detailOf(job)), change };
      if (await this.repo.transition(id, 'WAITING_FOR_PARTS', { workState: 'AWAITING_CUSTOMER', reviewDetail: detail as never, ...planFields(placed) })) {
        await this.tellIfMoved(job, placed, job.serviceType);
        this.askCustomer(job, job.serviceType, job.slotStart, slotStart, cost, cost, reasonText(reason));
        await this.tellTechnician(id, 'New time proposed', `${job.serviceType} for ${job.vehicle.make} ${job.vehicle.model}: ${when(slotStart)}, once the customer accepts.`);
        if (trace) await this.record(job, trace, `The customer was asked to accept ${when(slotStart)}.`, { output: { workState: 'AWAITING_CUSTOMER', slotStart, customerMessage: reasonText(reason) } });
      }
      return;
    }
    if (await this.repo.transition(id, 'WAITING_FOR_PARTS', { workState: 'SCHEDULED', status: 'CONFIRMED', ...planFields(placed) })) {
      await this.tellIfMoved(job, placed, job.serviceType);
      this.confirmed(await this.require(id));
      if (trace) await this.record(job, trace, `Confirmed for ${when(slotStart)} the same day.`, { output: { workState: 'SCHEDULED', slotStart } });
    }
  }

  /** Mid-repair: once every extra part is answered and here, plan the rest of the work and send that time to both. */
  private async resume(job: Job) {
    if (job.workState === 'AWAITING_CUSTOMER') return; // the customer is still choosing the new time
    // The customer already agreed a later time because of this part: that time stays.
    if (detailOf(job).change?.returnTo && job.slotStart > this.now()) {
      await this.tellTechnician(job.id, 'Part ready', `The parts for ${carOf(job)} (${job.serviceType}) are here. The repair continues ${when(job.slotStart)}, as agreed with the customer.`);
      return;
    }
    const parts = job.partRequests.filter((r) => r.status !== 'REJECTED');
    if (!job.partRequests.some((r) => r.approval)) return;
    if (parts.some((r) => r.status !== 'ARRIVED' || r.approval === 'PENDING' || r.approval === 'DECLINED')) return;

    const diagnosis = job.diagnosis;
    const service = diagnosis ? await this.repo.service(diagnosis.fault) : null;
    const durationMin = diagnosis?.estimatedMinutes ?? Math.round((job.slotEnd.getTime() - job.slotStart.getTime()) / 60_000);
    const request = placeRequest(job, { serviceType: job.serviceType, durationMin, severity: diagnosis?.severity ?? 'MEDIUM', service, preferred: this.now() });
    const trace = new ReplanTrace('PART_ARRIVED', 'The extra parts for a repair in progress are here and agreed, so the rest of the work is planned.', this.visitFacts(job));
    const placed = await this.replanner.place({ ...request, technicianId: job.technicianId ?? undefined }, trace);
    const car = `${job.vehicle.make} ${job.vehicle.model}`;
    if (!placed) {
      for (const admin of await this.repo.admins()) {
        this.notify(admin, 'A repair needs a time', `The parts for ${car} (${job.serviceType}) are ready, but there is no free time in the next seven days.`);
      }
      await this.record(job, trace, 'No free time in the next seven days; the admins were told.', { status: 'FAILED' });
      return;
    }
    if (!(await this.repo.reschedule(job.id, job.slotStart, planFields(placed)))) return;

    const time = `${when(placed.slotStart)}, ready by about ${when(placed.slotEnd)}`;
    await this.record(job, trace, `The repair continues ${time}; the customer and technician were told.`, { output: { slotStart: placed.slotStart, technicianId: placed.technicianId } });
    this.notify(job.customer.user, 'Your repair has a new time', `The parts are confirmed. Work on your ${job.serviceType} continues ${time}.`);
    await this.tellTechnician(job.id, 'Your repair has a new time', `${job.serviceType} for ${car} continues ${time}.`);
    if (job.technicianId !== placed.technicianId && job.technician?.user) {
      this.notify(job.technician.user, 'Job moved', `${job.serviceType} for ${car} now has another technician.`);
    }
  }

  /** A cancelled visit gives its reserved parts back. */
  async release(id: string) {
    const job = await this.require(id);
    for (const request of job.partRequests.filter((r) => r.status !== 'REJECTED')) {
      await this.sourcing.decide(request.id, 'REJECTED').catch((error: Error) => console.error('Could not release a part:', error.message));
    }
  }

  // ------------------------------------------------------------------ steps
  /** Sets the parts aside, then either confirms the visit or leaves it waiting for them. */
  private async finalise(id: string, requestedById: string): Promise<'SCHEDULED' | 'WAITING_FOR_PARTS'> {
    const job = await this.require(id);
    const held = new Set(job.partRequests.filter((r) => r.status !== 'REJECTED').map((r) => r.partName));
    const wanted = (job.diagnosis?.parts ?? []).filter((p) => !held.has(p.part.name));
    let missing = false;
    if (wanted.length) {
      const requests = await this.repo.createPartRequests(id, requestedById, wanted.map((p) => ({ partName: p.part.name, quantity: p.quantity, reason: 'Needed for the booked service' })));
      for (const request of requests) {
        const result = await this.sourcing.source(request, { dealershipId: job.dealershipId, vehicleModel: job.vehicle.model })
          .catch((error: Error) => { console.error('Part sourcing failed:', error.message); return undefined; });
        // A part on our own shelf is already set aside, however soon the visit starts.
        if (!result?.expectedAt || (result.source !== 'IN_HOUSE' && result.expectedAt > job.slotStart)) missing = true;
      }
    }

    const state = missing ? 'WAITING_FOR_PARTS' : 'SCHEDULED';
    // Sourcing is slow, so the customer may have cancelled meanwhile: keep it cancelled and put the parts back.
    if (!(await this.repo.settle(id, { workState: state, status: missing ? 'PENDING' : 'CONFIRMED' }))) {
      await this.release(id);
      throw new ConflictError('This booking was cancelled');
    }

    if (missing) {
      this.notify(job.customer.user, 'Waiting for a part', `Our technician checked your car. A part for your ${job.serviceType} is not here yet. We will confirm your time once it arrives.`);
      for (const admin of await this.repo.admins()) {
        this.notify(admin, 'A job is waiting for parts', `${job.serviceType} for ${job.customer.user.name} on ${when(job.slotStart)} needs parts. Open the appointment to order them or mark them as arrived.`);
      }
      return 'WAITING_FOR_PARTS';
    }
    this.confirmed(job);
    return 'SCHEDULED';
  }

  private confirmed(job: Job) {
    const { customer, technician } = confirmedMessages(job);
    this.notify(job.customer.user, customer.title, customer.body);
    if (job.technician?.user) this.notify(job.technician.user, technician.title, technician.body);
  }

  private askCustomer(job: Job, serviceType: string, from: Date, to: Date, fromCost: number, toCost: number, note?: string, needed = '') {
    const message = changeMessage({ serviceType, from, to, fromCost, toCost, note, needed });
    this.notify(job.customer.user, message.title, message.body);
  }

  /** The customer asked for someone: say so if the visit had to go to another person. */
  private async tellIfMoved(job: Job, placed: Placed | null, serviceType: string) {
    const chosen = detailOf(job).chosenTechnicianId;
    if (!chosen || !placed || job.technicianId !== chosen || placed.technicianId === chosen) return;
    const name = (await this.repo.job(job.id))?.technician?.user?.name ?? 'Another technician';
    this.notify(job.customer.user, 'Your technician has changed', `${name} will take care of your ${serviceType}. The technician you chose is not available for it.`);
  }

  private async tellTechnician(id: string, title: string, body: string) {
    const user = (await this.repo.job(id))?.technician?.user;
    if (user) this.notify(user, title, body);
  }

  /**
   * The decision is already saved. Translating and emailing take seconds, so the person who pressed the button does
   * not wait for them, and a failure is only logged.
   */
  private notify(user: Person, title: string, body: string): void {
    const failed = (error: Error) => console.error('Could not send a review notification:', error.message);
    try {
      void this.tell(user, title, body).catch(failed);
    } catch (error) {
      failed(error as Error);
    }
  }

  private diagnosisOf(job: Job) {
    if (!job.diagnosis) throw new BadRequestError('This appointment has no diagnosis to check');
    return job.diagnosis;
  }

  private async require(id: string): Promise<Job> {
    const job = await this.repo.job(id);
    if (!job) throw new NotFoundError('Appointment');
    return job;
  }

  /** The technician holding the job, or the admin so that a job never gets stuck. */
  private async forReviewer(actor: AuthUser, id: string) {
    const job = await this.require(id);
    const assigned = actor.role === 'TECHNICIAN' && Boolean(actor.technicianId) && actor.technicianId === job.technicianId;
    if (!assigned && !isStaff(actor)) throw new ForbiddenError('This job is assigned to another technician');
    return job;
  }
}
