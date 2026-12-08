/** Plain-English answers about a customer's open visits. Everything said here is read from the booking. */
import type { AssistantReply } from '../types/assistant';

export interface OpenVisit {
  id: string; serviceType: string; status: string; workState: string | null; slotStart: Date;
  vehicle: { registrationNo: string }; technician: { name: string } | null; repair: { stage: string } | null;
}
type Answer = Pick<AssistantReply, 'answer' | 'actions'>;

const WORK: Record<string, string> = {
  AWAITING_REVIEW: 'waiting for the technician to check it',
  AWAITING_CUSTOMER: 'waiting for your answer',
  WAITING_FOR_PARTS: 'waiting for parts. The time is confirmed once they arrive',
};
const STAGE: Record<string, string> = {
  INSPECTION_IN_PROGRESS: 'being inspected', WAITING_FOR_CUSTOMER_APPROVAL: 'waiting for your approval',
  WAITING_FOR_PARTS: 'waiting for parts', REPAIR_IN_PROGRESS: 'being repaired', QUALITY_CHECK: 'being tested',
  VEHICLE_READY: 'ready to collect', DELIVERED: 'handed back',
};
const STATUS: Record<string, string> = { PENDING: 'waiting to be confirmed', CONFIRMED: 'confirmed', IN_PROGRESS: 'being worked on', DELAYED: 'delayed' };

const when = (date: Date) => new Intl.DateTimeFormat('en-IN', {
  weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
}).format(date);

function line(v: OpenVisit) {
  const name = `${v.serviceType} for ${v.vehicle.registrationNo}`;
  // Not booked into a time yet, so none is given.
  if (v.workState && WORK[v.workState]) return `${name}: ${WORK[v.workState]}.`;
  const state = (v.repair && STAGE[v.repair.stage]) || STATUS[v.status] || 'booked';
  return `${name} on ${when(v.slotStart)}${v.technician ? ` with ${v.technician.name}` : ''}: ${state}.`;
}

const go = (label: string, href: string) => ({ type: 'navigate' as const, label, href });
const open = (v: OpenVisit) => go(`Open ${v.serviceType}, ${v.vehicle.registrationNo}`, `/portal/appointments/${v.id}`);
const NEW_VISIT = [go('Report a problem and book', '/portal/complaint/new'), go('Choose a technician', '/portal/technicians')];

/** Where each open visit stands, with a link to it; how to book when there is none. */
export function statusAnswer(visits: OpenVisit[]): Answer {
  if (!visits.length) return { answer: 'You have no open visit. Report a problem or choose a technician to book one.', actions: NEW_VISIT };
  return { answer: visits.map(line).join(' '), actions: visits.map(open) };
}

/** For a booking request: the visits already open, then how to book another. */
export function bookingAnswer(visits: OpenVisit[]): Answer {
  if (!visits.length) return statusAnswer(visits);
  return {
    answer: `You already have: ${visits.map(line).join(' ')} Open it to answer a time change or to cancel it. To book another visit, report a problem or choose a technician.`,
    actions: [...visits.map(open), ...NEW_VISIT],
  };
}
