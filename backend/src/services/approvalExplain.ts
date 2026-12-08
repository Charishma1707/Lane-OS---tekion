/**
 * Plain-English explanation of one approval: what happened, why a person has to decide, and exactly what each
 * button does. Built only from what the approval stores, so it never promises more than the system will do.
 */
export interface ApprovalExplanation {
  situation: string; // what happened that led here
  why: string[]; // why the system did not act on its own
  ifApproved: string[];
  ifRejected: string[];
  applies: boolean; // approving changes the schedule or a booking by itself
}

interface Visit { serviceType: string; customer: { user: { name: string } }; vehicle: { make: string; model: string } }
interface Row { kind: string; title: string; confidence: number | null; payload: unknown; appointment: Visit | null }

const percent = (n: number) => `${Math.round(n * 100)}%`;
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const words = (code: string) => code.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());

function whose(visit: Visit | null) {
  return visit ? `${visit.customer.user.name}'s ${visit.vehicle.make} ${visit.vehicle.model} (${visit.serviceType})` : 'this visit';
}

const at = (iso: unknown) => (typeof iso === 'string'
  ? new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(new Date(iso))
  : 'later');

/** The parts agent found a faster source that costs more than it may spend alone, or could not keep the visit's time. */
function partsAgent(row: Row, p: Record<string, unknown>): ApprovalExplanation {
  const recorded = 'Your decision and name are saved in the event log.';
  if (row.kind === 'PART_TRANSFER' && p.runId) {
    return {
      situation: `The ${p.part} for ${whose(row.appointment)} was reported late: it was due ${at(p.expectedBefore)} and is now expected ${at(p.expectedNow)}. ${p.to} has it in stock and can deliver ${at(p.fasterArrival)}.`,
      why: [`Fetching it from ${p.to} costs ${rupees(Number(p.costInr))}, above the ${rupees(Number(p.spendLimitInr))} the system may spend without a person.`],
      ifApproved: [`The part is reserved at ${p.to} and the late order is released.`, 'If the repair is under way, the rest of the work is planned for after the part arrives. The customer and technician are told the new arrival time.', recorded],
      ifRejected: [`The current order stays and the part arrives ${at(p.expectedNow)}. The customer and technician are told that time.`, recorded],
      applies: true,
    };
  }
  return {
    situation: `The ${p.part ?? 'part'} for ${whose(row.appointment)} now arrives ${at(p.arrival)}, but ${p.reason ?? 'the visit cannot keep its time'}.`,
    why: ["A new day for a visit that has not started needs the customer's agreement, and the system could not settle it alone."],
    ifApproved: ['You take it up: call the customer and agree a new time from the visit page.', recorded],
    ifRejected: ['You decide no action is needed (for example, it was already sorted out).', recorded],
    applies: false,
  };
}

/** A real visit had to be re-planned and nothing was free for a week. */
function replan(row: Row, p: Record<string, unknown>): ApprovalExplanation {
  const recorded = 'Your decision and name are saved in the event log.';
  return {
    situation: `${typeof p.event === 'string' ? p.event : 'A visit had to move.'} The scheduler tried the next seven days for ${whose(row.appointment)} and found no technician and bay free.`,
    why: ['Only a person can offer the customer something outside the plan: a later date, another centre, or overtime.'],
    ifApproved: ['You take it up: call the customer and set a time from the visit page.', recorded],
    ifRejected: ['You decide no action is needed (for example, the customer cancelled).', recorded],
    applies: false,
  };
}

/** Older items with no plan attached: approving records the decision only. */
function recordOnly(row: Row, payload: Record<string, unknown>): ApprovalExplanation {
  const recorded = 'Your decision and name are saved in the event log. Nothing else changes by itself, so follow it up from the visit.';
  if (row.kind === 'PART_TRANSFER') {
    const from = typeof payload.from === 'string' ? payload.from : 'a sister centre';
    return {
      situation: `A part for ${whose(row.appointment)} is not in stock here. ${payload.qty ?? 1} can be brought from ${from}.`,
      why: ['Taking stock from another centre costs that centre its stock and adds transport, so an advisor agrees to it first.'],
      ifApproved: [`You agree to bring the part from ${from}. Arrange the transfer with them.`, recorded],
      ifRejected: ['No transfer is made. Order the part another way or tell the customer it will take longer.', recorded],
      applies: false,
    };
  }
  if (row.kind === 'ESCALATION') {
    const reason = typeof payload.reason === 'string' ? payload.reason : 'A case the system does not handle on its own';
    return {
      situation: `${reason}: ${row.title.replace(/^Escalate:\s*/i, '')} for ${whose(row.appointment)}.`,
      why: ['The same problem coming back, or a case with no clear plan, needs a person to look at it. The system does not decide this itself.'],
      ifApproved: ['You take it up: check the earlier work, and call the customer.', recorded],
      ifRejected: ['You decide no extra action is needed.', recorded],
      applies: false,
    };
  }
  const fault = typeof payload.fault === 'string' ? words(payload.fault) : row.title.replace(/^Approve diagnosis:\s*/i, '');
  const sure = row.confidence !== null ? ` It was ${percent(row.confidence)} sure.` : '';
  return {
    situation: `The problem chat found "${fault}" for ${whose(row.appointment)}.${sure}`,
    why: ['It was not sure enough to act on its own, so a person checks the finding before work and parts are planned around it.'],
    ifApproved: ['You agree with the finding.', recorded],
    ifRejected: ['You do not agree. Ask the technician to inspect the car before any work.', recorded],
    applies: false,
  };
}

export function explainApproval(row: Row): ApprovalExplanation {
  const payload = (row.payload ?? {}) as Record<string, unknown>;
  if (payload.workflow === 'PARTS_AGENT') return partsAgent(row, payload);
  if (payload.workflow === 'REPLAN') return replan(row, payload);
  return recordOnly(row, payload);
}
