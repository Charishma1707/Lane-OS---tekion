/**
 * The parts of a technician's review that need no database or notifications: how a job is described to the
 * scheduler, how a placed slot is saved, and the wording of each message. ReviewService makes the decisions.
 */
import { INSPECTION_FAULT, requirementFor } from '../config/serviceCatalog';
import type { ReviewRepository } from '../repositories/review.repository';
import { istDateKey } from '../utils/time';
import type { Placed } from './replan';

export interface ReviewDetail {
  chosenTechnicianId?: string; // the customer asked for this person
  note?: string;
  original?: { fault: string; severity: string; minutes: number; costInr: number; parts: { partId: string; quantity: number }[] };
  change?: {
    fromStart: string; toStart: string; fromCostInr: number; toCostInr: number;
    reason?: ChangeReason; // why we moved it, shown to the customer
    returnTo?: string; // the state the visit goes back to once accepted; none = the technician's first check
  };
}

/** Why a visit was given a new time. The customer's page words it in their language from these facts. */
export type ChangeKind = 'PART_LATE' | 'PART_DELAYED' | 'PART_ARRIVED_LATE' | 'CUSTOMER_REBOOK' | 'BAY_MAINTENANCE' | 'TECHNICIAN_LEAVE' | 'SERVICE_ADDED';
export interface ChangeReason { kind: ChangeKind; part?: string; from?: string; arrivesAt?: string; days?: number; asked?: string }

export type Job = NonNullable<Awaited<ReturnType<ReviewRepository['job']>>>;
export interface PlaceChange { serviceType: string; durationMin: number; severity: string; service: { skill: string; bayKind: string } | null; preferred: Date }
export interface Message { title: string; body: string }

/** A date and time as customers read it, in India time. */
export const when = (date: Date) => new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(date);
/** An amount in rupees with Indian digit grouping. */
export const rupees = (value: number) => `₹${value.toLocaleString('en-IN')}`;
/** Two part lists are the same job whatever their order. */
export const partsKey = (parts: { partId: string; quantity: number }[]) => parts.map((p) => `${p.partId}:${p.quantity}`).sort().join(',');
/** The review details stored on the appointment (empty when there are none). */
export const detailOf = (job: Job) => (job.reviewDetail ?? {}) as ReviewDetail;

/** The appointment fields a newly placed slot changes. */
export function planFields(placed: Placed | null) {
  if (!placed) return {};
  const { technicianId, bayId, slotStart, slotEnd, etaExplanation } = placed;
  return { technicianId, bayId, slotStart, slotEnd, eta: slotEnd, partsReadyAt: slotStart, etaExplanation: etaExplanation as never };
}

/** What the scheduler needs to place this job again, keeping the technician the customer chose. */
export function placeRequest(job: Job, change: PlaceChange) {
  const { serviceType, durationMin, severity, service, preferred } = change;
  const requirement = service ?? requirementFor(serviceType);
  return {
    appointmentId: job.id, dealershipId: job.dealershipId, serviceType, skill: requirement.skill, bayKind: requirement.bayKind, durationMin, severity,
    confidence: null, customer: { name: job.customer.user.name, language: job.customer.user.language },
    technicianId: detailOf(job).chosenTechnicianId,
    // An inspection can be done by anyone, until a technician names the real fault.
    anySkill: job.diagnosis?.fault === INSPECTION_FAULT && serviceType === job.serviceType,
    vehicleLabel: `${job.vehicle.make} ${job.vehicle.model}`, preferred,
  };
}

// ---- messages ------------------------------------------------------------------------------------------

const dayOf = (key: string) => new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(`${key}T12:00:00+05:30`));

/** The reason in a sentence, for messages (which are translated on the way out). */
export function reasonText(reason: ChangeReason): string {
  const arrives = reason.arrivesAt ? when(new Date(reason.arrivesAt)) : 'later';
  switch (reason.kind) {
    case 'PART_LATE': return `The ${reason.part ?? 'part'} is not in stock at our service centre. It is coming from ${reason.from ?? 'a warehouse'} and arrives ${arrives}, after your booked time.`;
    case 'PART_DELAYED': return `The ${reason.part ?? 'part'} from ${reason.from ?? 'the warehouse'} is delayed by ${reason.days ?? 1} day${reason.days === 1 ? '' : 's'} and now arrives ${arrives}.`;
    case 'PART_ARRIVED_LATE': return 'The part arrived later than your visit.';
    case 'CUSTOMER_REBOOK': return reason.asked ? `There is no free time on ${dayOf(reason.asked)}. This is the nearest free time.` : 'You asked for another day.';
    case 'BAY_MAINTENANCE': return 'The service bay for your visit is under maintenance that day.';
    case 'TECHNICIAN_LEAVE': return 'Your technician is on leave that day.';
    case 'SERVICE_ADDED': return 'The service you accepted makes the visit longer.';
  }
}

/** What the customer and the technician are told once a visit is confirmed. */
export function confirmedMessages(job: Job): { customer: Message; technician: Message } {
  const note = detailOf(job).note;
  const cost = job.diagnosis ? ` The estimate is ${rupees(job.diagnosis.estimatedCostInr)}.` : '';
  return {
    customer: {
      title: 'Your visit is confirmed',
      body: `Your ${job.serviceType} is booked for ${when(job.slotStart)}.${cost}${note ? ` Technician's note: ${note}` : ''}`,
    },
    technician: { title: 'Job confirmed', body: `${job.serviceType} for ${job.vehicle.make} ${job.vehicle.model}, ${when(job.slotStart)}.` },
  };
}

/** The customer is asked to accept a new day or a higher estimate, with the reason. */
export function changeMessage(change: { serviceType: string; from: Date; to: Date; fromCost: number; toCost: number; note?: string; needed?: string }): Message {
  const { serviceType, from, to, fromCost, toCost, note, needed = '' } = change;
  const time = istDateKey(from) !== istDateKey(to) ? ` The time moves from ${when(from)} to ${when(to)}.` : ` The time is ${when(to)}.`;
  const price = fromCost !== toCost ? ` The estimate changes from ${rupees(fromCost)} to ${rupees(toCost)}.` : '';
  return {
    title: 'Please check the change to your visit',
    body: `Your visit is now: ${serviceType}.${time}${price}${needed}${note ? ` Reason: ${note}` : ''} Open the appointment to accept, choose another day or cancel.`,
  };
}
