import { traceData } from '../utils/traceClean';
import { requirementFor } from '../config/serviceCatalog';
import { BadRequestError, ConflictError, NotFoundError } from '../errors/AppError';
import type { PartsAgentRepository } from '../repositories/partsAgent.repository';
import type { LogStep } from '../types/ai';
import type { Replanner } from './replan';
import type { ChangeReason, ProposeResult } from './review.service';

/** Gives a visit the next free time from a moment and asks the customer (ReviewService.propose). */
export type Propose = (appointmentId: string, input: { preferred: Date; reason: ChangeReason }) => Promise<ProposeResult>;

type Person = { id: string; email: string; language: string };
type Request = NonNullable<Awaited<ReturnType<PartsAgentRepository['request']>>>;
export interface Arrival { expectedAt: Date; distanceKm: number | null; driveMinutes: number | null; estimated: boolean }
/** When a part from this warehouse (null = our own shelf) would reach the service centre. */
export type Arrive = (dealershipId: string, warehouseId: string | null) => Promise<Arrival>;
interface Source extends Arrival { warehouseId: string | null; name: string }
export interface AgentResult { runId: string; status: 'COMPLETED' | 'AWAITING_APPROVAL'; steps: LogStep[] }

const when = (date: Date) => new Intl.DateTimeFormat('en-IN', {
  weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
}).format(date);
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** Collects what was noticed, checked, decided and done, so a person can read why. */
class Trail {
  readonly steps: LogStep[] = [];
  private last = Date.now();

  /** `input` is what the step had to go on, `output` what it found or did. */
  add(agent: string, step: string, summary: string, data: { input?: unknown; output?: unknown } = {}) {
    const now = Date.now();
    this.steps.push({ agent, step, summary, durationMs: now - this.last, input: data.input ? traceData(data.input) : undefined, output: data.output ? traceData(data.output) : undefined });
    this.last = now;
  }
}

/**
 * When a part is reported late: look for a faster source, choose, act, re-plan the repair, check the result and tell
 * people. It acts alone for ordinary parts; above the spending limit it proposes and waits for the admin.
 */
export class PartsAgentService {
  constructor(
    private readonly repo: PartsAgentRepository,
    private readonly arrive: Arrive,
    private readonly replanner: Pick<Replanner, 'place'>,
    private readonly tell: (user: Person, title: string, body: string) => Promise<void>,
    private readonly spendLimitInr: number,
    private readonly now: () => Date = () => new Date(),
    private readonly propose?: Propose,
  ) {}

  /**
   * The desk says the part did not come and names how many days late it is. The arrival moves by exactly that, and a
   * visit that now needs the part before it arrives gets the next free time after it, sent to the customer and the
   * technician. No other warehouse is chosen behind the desk's back.
   */
  async delayed(requestId: string, days: number): Promise<{ expectedAt: Date; rescheduled: ProposeResult | 'NOT_NEEDED' }> {
    const request = await this.waiting(requestId);
    const held = request.reservation!;
    const late = new Date(held.expectedAt.getTime() + days * 86_400_000);
    await this.repo.delay(requestId, late);
    const job = request.appointment;
    const neededBy = job.slotStart <= this.now() ? job.slotEnd : job.slotStart;
    const part = held.part.name ?? request.partName;
    if (late > neededBy && this.propose) {
      const reason: ChangeReason = { kind: 'PART_DELAYED', part, from: held.warehouse?.name ?? 'our own store', days, arrivesAt: late.toISOString() };
      const rescheduled = await this.propose(job.id, { preferred: late, reason });
      await this.tellAdmins('A delayed part moved a visit', `${part} for ${job.vehicle.registrationNo} now arrives ${when(late)}. ${rescheduled === 'NO_TIME' ? 'No free time was found: please call the customer.' : 'The customer was sent a new time.'}`);
      return { expectedAt: late, rescheduled };
    }
    await Promise.all([
      job.technician?.user && this.say(job.technician.user, 'Part timing changed', `${part} for ${job.vehicle.registrationNo} now arrives ${when(late)}. The job time stays ${when(job.slotStart)}.`),
      this.say(job.customer.user, 'Update on a part for your car', `The ${part} for your ${job.serviceType} now arrives ${when(late)}. Your visit time does not change.`),
    ]);
    // Still a real disruption, though it changed nothing: recorded so the monitor and analytics see it.
    await this.quietly(async () => {
      const from = held.warehouse?.name ?? 'our own store';
      const disruptionId = await this.repo.openDelay(job.id, { source: 'LIVE', kind: 'PART_DELAYED', event: `${part} from ${from} is delayed by ${days} day${days === 1 ? '' : 's'} and now arrives ${when(late)}.`, requestId, part, from, days, expectedNow: late.toISOString() });
      const trail = new Trail();
      trail.add('Inventory', 'noticed', `${part} from ${from} is delayed by ${days} day${days === 1 ? '' : 's'}: now ${when(late)} instead of ${when(held.expectedAt)}.`, { input: { requestId, days }, output: { expectedBefore: held.expectedAt, expectedNow: late } });
      trail.add('Scheduling', 'rescheduled', `Not needed: the part still arrives before the visit needs it (${when(neededBy)}).`);
      trail.add('Customer Experience', 'told', 'The customer and technician were told the new arrival time.');
      await this.save(request, 'COMPLETED', trail, disruptionId);
      await this.repo.settleDelay(disruptionId, 'RESOLVED');
    });
    return { expectedAt: late, rescheduled: 'NOT_NEEDED' };
  }

  async lateReported(requestId: string, lateByHours: number): Promise<AgentResult> {
    const request = await this.waiting(requestId);
    const held = request.reservation!;
    const late = new Date(held.expectedAt.getTime() + lateByHours * 3_600_000);
    const trail = new Trail();
    const car = request.appointment.vehicle.registrationNo;
    const from = held.warehouse?.name ?? 'our own store';
    const disruptionId = await this.quietly(() => this.repo.openDelay(request.appointment.id, {
      source: 'LIVE', kind: 'PART_LATE', event: `${request.quantity} x ${request.partName} for ${car} from ${from} is ${lateByHours} h late: now expected ${when(late)} instead of ${when(held.expectedAt)}.`,
      requestId, part: request.partName, quantity: request.quantity, from, expectedBefore: held.expectedAt.toISOString(), expectedNow: late.toISOString(), lateByHours,
    }));
    trail.add('Inventory', 'noticed', `${request.quantity} x ${request.partName} for ${car} from ${held.warehouse?.name ?? 'our own store'} is now expected ${when(late)} instead of ${when(held.expectedAt)}.`, {
      input: { requestId, lateByHours, part: request.partName, quantity: request.quantity, appointmentStatus: request.appointment.status },
      output: { heldAt: held.warehouse?.name ?? 'our own store', expectedBefore: held.expectedAt, expectedNow: late },
    });

    const sources = await this.sources(request);
    trail.add('Inventory', 'checked_stock', sources.length
      ? `Other places with stock: ${sources.map((s) => `${s.name} (${when(s.expectedAt)})`).join(', ')}.`
      : 'No other place has enough free stock.', { input: { partId: held.partId, quantity: request.quantity }, output: { sources } });

    const best = sources.find((s) => s.expectedAt < late);
    const cost = held.part.unitPriceInr * request.quantity;
    if (best && cost > this.spendLimitInr) {
      trail.add('Supervisor', 'decided', `${best.name} is faster, but the part costs ${rupees(cost)}, above the ${rupees(this.spendLimitInr)} limit. Waiting for the admin.`,
        { input: { fastest: best, costInr: cost, spendLimitInr: this.spendLimitInr, lateArrival: late }, output: { proposal: { requestId, warehouseId: best.warehouseId } } });
      await this.repo.delay(requestId, late);
      await this.tellAdmins('A part change needs your approval', `${request.partName} for ${car} is late. ${best.name} can deliver ${when(best.expectedAt)}. Approve it in the approval queue or on the appointment.`);
      const result = await this.save(request, 'AWAITING_APPROVAL', trail, disruptionId);
      await this.quietly(async () => {
        await this.repo.askApproval({
          kind: 'PART_TRANSFER', appointmentId: request.appointment.id, disruptionId,
          title: `Fetch ${request.quantity} x ${request.partName} for ${car} from ${best.name} (${rupees(cost)}, above the ${rupees(this.spendLimitInr)} limit)`,
          payload: {
            workflow: 'PARTS_AGENT', runId: result.runId, requestId, part: request.partName, quantity: request.quantity, car,
            from, to: best.name, toWarehouseId: best.warehouseId, expectedBefore: held.expectedAt.toISOString(), expectedNow: late.toISOString(),
            fasterArrival: best.expectedAt.toISOString(), costInr: cost, spendLimitInr: this.spendLimitInr, visitStart: request.appointment.slotStart.toISOString(),
          },
        });
        if (disruptionId) await this.repo.settleDelay(disruptionId, 'AWAITING_APPROVAL');
      });
      return result;
    }
    trail.add('Supervisor', 'decided', best
      ? `Switch to ${best.name}: it arrives ${when(best.expectedAt)}, and ${rupees(cost)} is within the limit.`
      : `Keep the current order: nothing arrives sooner than ${when(late)}.`, { input: { fastest: best ?? null, costInr: cost, spendLimitInr: this.spendLimitInr, lateArrival: late }, output: { chosen: best?.name ?? 'keep the order' } });
    return this.act(request, trail, best ?? null, late, disruptionId);
  }

  /** The admin says yes to what was proposed. Stock is looked up again, as it may have changed. */
  async approve(runId: string): Promise<AgentResult> {
    const run = await this.repo.claimRun(runId);
    if (!run) throw new ConflictError('There is nothing waiting for approval');
    await this.quietly(() => this.repo.closeApproval(runId, 'APPROVED'));
    const request = await this.waiting(run.proposal.requestId);
    const chosen = (await this.sources(request)).find((s) => s.warehouseId === run.proposal.warehouseId);
    if (!chosen) throw new ConflictError('That warehouse no longer has the part. Report the delay again.');
    const trail = new Trail();
    trail.add('Supervisor', 'approved', `The admin approved switching to ${chosen.name}.`);
    return this.act(request, trail, chosen, request.reservation!.expectedAt, run.disruptionId);
  }

  /** The admin says no: the late order stays, and the visit is handled for the later arrival. */
  async decline(runId: string): Promise<AgentResult> {
    const run = await this.repo.claimRun(runId);
    if (!run) throw new ConflictError('There is nothing waiting for approval');
    await this.quietly(() => this.repo.closeApproval(runId, 'REJECTED'));
    const request = await this.waiting(run.proposal.requestId);
    const trail = new Trail();
    trail.add('Supervisor', 'declined', 'The admin declined the faster, costlier source, so the current order stays.');
    return this.act(request, trail, null, request.reservation!.expectedAt, run.disruptionId);
  }

  /** Recording the disruption and the queue item never stops the part from being handled. */
  private async quietly<T>(work: () => Promise<T>): Promise<T | undefined> {
    try {
      return await work();
    } catch (error) {
      console.error('Parts agent bookkeeping failed:', (error as Error).message);
      return undefined;
    }
  }

  private async act(request: Request, trail: Trail, source: Source | null, late: Date, disruptionId?: string): Promise<AgentResult> {
    const job = request.appointment;
    let arrival = late;
    if (source && (await this.repo.move(request.id, {
      warehouseId: source.warehouseId, expectedAt: source.expectedAt, distanceKm: source.distanceKm,
      driveMinutes: source.driveMinutes, estimated: source.estimated,
    }))) {
      arrival = source.expectedAt;
      trail.add('Inventory', 'switched_source', `Reserved at ${source.name} and released the delayed one.`);
    } else {
      await this.repo.delay(request.id, late);
      trail.add('Inventory', 'kept_order', source ? `${source.name} ran out meanwhile, so the order stays.` : `Updated the arrival time to ${when(late)}.`);
    }

    // Only a repair already under way is moved alone. A visit not yet started needs the customer's yes for a new day.
    const underWay = job.repair?.stage === 'WAITING_FOR_PARTS' && job.workState !== 'WAITING_FOR_PARTS';
    let start = job.slotStart;
    let problem: string | null = null;
    if (arrival <= job.slotStart) {
      trail.add('Scheduling', 'rescheduled', 'The current time still works.');
    } else if (underWay) {
      const placed = await this.place(request, arrival);
      if (placed && (await this.repo.reschedule(job.id, job.slotStart, {
        technicianId: placed.technicianId, bayId: placed.bayId, slotStart: placed.slotStart, slotEnd: placed.slotEnd,
        eta: placed.slotEnd, partsReadyAt: arrival, etaExplanation: placed.etaExplanation as never,
      }))) {
        start = placed.slotStart;
        trail.add('Scheduling', 'rescheduled', `Work continues ${when(placed.slotStart)}, ready by about ${when(placed.slotEnd)}.`);
      } else {
        problem = 'no free time was found after the part arrives';
        trail.add('Scheduling', 'rescheduled', 'No free time found after the part arrives.');
      }
    } else {
      problem = 'the visit is due before the part arrives';
      trail.add('Scheduling', 'rescheduled', `Not moved: ${problem}. A new time has to be agreed with the customer.`);
    }
    trail.add('Supervisor', 'verified', problem ? `Needs a person: ${problem}.` : `Checked: the part arrives ${when(arrival)}, before work continues.`);

    const timing = start.getTime() === job.slotStart.getTime() ? '' : ` Work now continues ${when(start)}.`;
    // Sent side by side: each message may also go by email, and the admin is waiting for this screen.
    await Promise.all([
      this.say(job.customer.user, 'Update on a part for your car', `The ${request.partName} for your ${job.serviceType} is now expected ${when(arrival)}.${timing}`),
      job.technician?.user && this.say(job.technician.user, 'Part timing changed', `${request.partName} for ${job.vehicle.registrationNo} is expected ${when(arrival)}.${timing}`),
      this.tellAdmins(problem ? 'A late part needs your help' : 'A late part was handled',
        `${request.partName} for ${job.vehicle.registrationNo}: ${trail.steps.map((s) => s.summary).join(' ')}`),
    ]);
    trail.add('Customer Experience', 'told', 'The customer, technician and admin were told.');
    if (disruptionId) {
      await this.quietly(async () => {
        if (problem) {
          await this.repo.askApproval({
            kind: 'ESCALATION', appointmentId: job.id, disruptionId,
            title: `Agree a new time for ${job.serviceType} (${job.vehicle.registrationNo}): ${problem}`,
            payload: { workflow: 'PARTS_AGENT', reason: problem, part: request.partName, arrival: arrival.toISOString(), visitStart: job.slotStart.toISOString(), car: job.vehicle.registrationNo },
          });
        }
        await this.repo.settleDelay(disruptionId, problem ? 'AWAITING_APPROVAL' : 'RESOLVED');
      });
    }
    return this.save(request, 'COMPLETED', trail, disruptionId);
  }

  /** Our own shelf and every other warehouse with enough free stock, soonest first. */
  private async sources(request: Request): Promise<Source[]> {
    const held = request.reservation!;
    const { dealershipId } = request.appointment;
    const places: { warehouseId: string | null; name: string }[] = [];
    if (held.warehouseId && (await this.repo.ownStock(dealershipId, held.partId)) >= request.quantity) places.push({ warehouseId: null, name: 'our own store' });
    for (const w of await this.repo.holding(held.partId)) {
      if (w.warehouseId !== held.warehouseId && w.free >= request.quantity) places.push(w);
    }
    const found = await Promise.all(places.map(async (p) => ({ warehouseId: p.warehouseId, name: p.name, ...(await this.arrive(dealershipId, p.warehouseId)) })));
    return found.sort((a, b) => a.expectedAt.getTime() - b.expectedAt.getTime());
  }

  private place(request: Request, preferred: Date) {
    const job = request.appointment;
    const requirement = requirementFor(job.serviceType);
    return this.replanner.place({
      appointmentId: job.id, dealershipId: job.dealershipId, serviceType: job.serviceType, skill: requirement.skill, bayKind: requirement.bayKind,
      durationMin: job.diagnosis?.estimatedMinutes ?? Math.round((job.slotEnd.getTime() - job.slotStart.getTime()) / 60_000),
      severity: job.diagnosis?.severity ?? 'MEDIUM', confidence: null,
      customer: { name: job.customer.user.name, language: job.customer.user.language },
      vehicleLabel: `${job.vehicle.make} ${job.vehicle.model}`, technicianId: job.technicianId ?? undefined,
      preferred: preferred > this.now() ? preferred : this.now(),
    });
  }

  private async waiting(requestId: string): Promise<Request> {
    const request = await this.repo.request(requestId);
    if (!request) throw new NotFoundError('Part request');
    if (request.status !== 'ORDERED' || !request.reservation) throw new BadRequestError('This part is not on its way');
    if (['CANCELLED', 'COMPLETED'].includes(request.appointment.status)) throw new BadRequestError('This job is closed');
    return request;
  }

  private async save(request: Request, status: AgentResult['status'], trail: Trail, disruptionId?: string): Promise<AgentResult> {
    const run = await this.repo.saveRun({ appointmentId: request.appointment.id, status, steps: trail.steps, disruptionId });
    return { runId: run.id, status, steps: trail.steps };
  }

  private async tellAdmins(title: string, body: string) {
    for (const admin of await this.repo.admins()) await this.say(admin, title, body);
  }

  private async say(user: Person, title: string, body: string) {
    try {
      await this.tell(user, title, body);
    } catch (error) {
      console.error('Could not send a late part message:', (error as Error).message);
    }
  }
}
