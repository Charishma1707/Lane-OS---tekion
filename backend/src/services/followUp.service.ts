import { env } from '../config/env';
import { COMPONENT_SKILLS } from '../config/componentSkills';
import { INSPECTION_FAULT, requirementFor } from '../config/serviceCatalog';
import { BadRequestError, ConflictError, NotFoundError } from '../errors/AppError';
import type { AiClient } from '../interfaces/aiClient';
import type { FollowUpRepository } from '../repositories/followUp.repository';
import type { TechnicianDirectoryRepository } from '../repositories/technicianDirectory.repository';
import type { AuthUser } from '../types/auth';
import type { BookingService } from './booking.service';
import { type RunRecorder, recordSingleStep } from './recordRun';

const DAY_MS = 86_400_000;
/** A finished visit is listed straight away, so the service team can ask how the car is; it drops off the list after a month. */
const DUE_UNTIL_DAYS = 30;
const RECHECK_MINUTES = 60;
const EXPLANATION = 'A technician needs to inspect the car again to find out what is needed. The cost is confirmed after the inspection.';

type Visit = Omit<NonNullable<Awaited<ReturnType<FollowUpRepository['visit']>>>, 'followUp'>;
type FollowUpRow = Awaited<ReturnType<FollowUpRepository['list']>>[number];
type Person = Visit['customer']['user'];

export interface Answer { fine: boolean; problem?: string }

const vehicleName = (v: Visit['vehicle']) => `${v.make} ${v.model}`;
const summary = (visit: Visit) => ({
  appointmentId: visit.id, service: visit.serviceType, date: visit.slotEnd, customer: visit.customer.user.name, vehicle: vehicleName(visit.vehicle),
  registrationNo: visit.vehicle.registrationNo, technician: visit.technician?.name ?? null, warrantyUntil: visit.vehicle.warrantyExpires,
});

/** Open problems first (likely repeats, then comebacks), then those waiting for an answer, then the finished ones. */
const rank = (f: FollowUpRow) => {
  if (f.status === 'PROBLEM') return f.hint === 'SAME_PART' ? 0 : f.comeback ? 1 : 2;
  return f.status === 'ASKED' ? 3 : 4;
};

/**
 * The check-in after a repair. The customer says whether there is a problem, the model only suggests whether it is the
 * same part, and an admin decides what happens next.
 */
export class FollowUpService {
  constructor(
    private readonly repo: FollowUpRepository,
    private readonly ai: Pick<AiClient, 'translate' | 'classifyComplaint'>,
    private readonly notify: (user: Person, title: string, body: string) => Promise<void>,
    private readonly booking: Pick<BookingService, 'book'>,
    private readonly checkups: Pick<TechnicianDirectoryRepository, 'checkupService' | 'createCheckup' | 'deleteComplaint'>,
    private readonly now: () => Date = () => new Date(),
    private readonly runs?: RunRecorder,
  ) {}

  async overview() {
    const now = this.now().getTime();
    const [due, followUps] = await Promise.all([
      this.repo.due(new Date(now - DUE_UNTIL_DAYS * DAY_MS)),
      this.repo.list(),
    ]);
    const items = [...followUps].sort((a, b) => rank(a) - rank(b)).map((f) => ({
      id: f.id, status: f.status, sentAt: f.sentAt, answeredAt: f.answeredAt, problem: f.problem, comeback: f.comeback, hint: f.hint,
      component: (f.detail as { component?: string } | null)?.component ?? null, closedNote: f.closedNote, rebookedId: f.rebookedId,
      ...summary(f.appointment),
    }));
    return { due: due.map(summary), items };
  }

  async ask(appointmentId: string) {
    const visit = await this.repo.visit(appointmentId);
    if (!visit) throw new NotFoundError('Appointment');
    if (visit.status !== 'COMPLETED') throw new BadRequestError('The visit is not finished yet');
    if (visit.followUp) throw new ConflictError('This visit has already been asked about');
    await this.repo.create(appointmentId);
    await this.tell(visit.customer.user, 'How is your car?',
      `You had ${visit.serviceType} on your ${vehicleName(visit.vehicle)}. Is everything working fine, or is there any problem since the visit? ` +
      `Please tell us in a few seconds on your visit page: ${env.APP_URL}/portal/appointments/${appointmentId}`);
    return { appointmentId, status: 'ASKED' };
  }

  /** Check-ins this customer has not answered. Nothing about the model's hint is included. */
  async mine(actor: AuthUser) {
    if (!actor.customerId) return [];
    const rows = await this.repo.mine(actor.customerId);
    return rows.map((f) => ({ appointmentId: f.appointment.id, service: f.appointment.serviceType, vehicle: vehicleName(f.appointment.vehicle), sentAt: f.sentAt }));
  }

  async answer(actor: AuthUser, appointmentId: string, input: Answer) {
    const visit = await this.repo.visit(appointmentId);
    // Someone else's visit looks the same as one that was never asked about.
    if (!visit?.followUp || !actor.customerId || visit.customerId !== actor.customerId) throw new NotFoundError('Check-in');
    const problem = input.problem?.trim();
    if (!input.fine && !problem) throw new BadRequestError('Tell us what is wrong');

    const answeredAt = this.now();
    if (input.fine) {
      await this.claimAnswer(appointmentId, { status: 'FINE', answeredAt });
      return { status: 'FINE' };
    }
    // The customer has said the repair has a problem, so it is saved before anything the model might say.
    const warranty = visit.vehicle.warrantyExpires;
    const comeback = !!warranty && warranty >= answeredAt;
    await this.claimAnswer(appointmentId, { status: 'PROBLEM', answeredAt, problem: problem!, comeback, hint: 'CHECK' });
    await this.addHint(visit, problem!);

    await this.tell(visit.customer.user, 'We have your message',
      `Thank you for telling us about your ${vehicleName(visit.vehicle)}. Our service team will look at it and contact you.`);
    for (const admin of await this.repo.admins()) {
      await this.tell({ ...admin, name: 'Admin' }, 'A customer reports a problem after a repair',
        `${visit.customer.user.name}: ${vehicleName(visit.vehicle)} after ${visit.serviceType}. "${problem}" Open Follow-ups to decide.`);
    }
    return { status: 'PROBLEM' };
  }

  /** Books an inspection for the same car, with the earlier technician when they can take it. */
  async book(actor: AuthUser, id: string, input: { date?: string }) {
    const followUp = await this.repo.byId(id);
    if (!followUp) throw new NotFoundError('Check-in');
    if (!(await this.repo.claim(id, ['PROBLEM'], { status: 'BOOKED' }))) throw new ConflictError('This one has already been dealt with');
    const visit = followUp.appointment;
    let complaintId: string | undefined;
    let appointmentId: string;
    try {
      const service = await this.checkups.checkupService(INSPECTION_FAULT);
      const note = `After ${visit.serviceType}: ${followUp.problem}`;
      const checkup = await this.checkups.createCheckup({
        customerId: visit.customerId, vehicleId: visit.vehicle.id, text: note, language: visit.customer.user.language,
        fault: INSPECTION_FAULT, severity: service?.severity ?? 'MEDIUM', minutes: service?.durationMin ?? RECHECK_MINUTES, explanation: EXPLANATION,
      });
      complaintId = checkup.complaintId;
      const request = { diagnosisId: checkup.diagnosisId, preferredDate: input.date, customerNote: note };
      ({ appointmentId } = await this.bookPreferring(actor, request, visit.technicianId));
    } catch (error) {
      // Nothing was booked, so it goes back on the list.
      if (complaintId) await this.checkups.deleteComplaint(complaintId).catch((e: Error) => console.error('Could not remove an unbooked check-up:', e.message));
      await this.repo.update(id, { status: 'PROBLEM' });
      throw error;
    }
    // The re-check exists now: failing to note its id must not put the problem back on the list.
    await this.repo.update(id, { rebookedId: appointmentId }).catch((e: Error) => console.error('Could not note the re-check:', e.message));
    return { appointmentId };
  }

  async close(id: string, input: { note: string }) {
    const done = await this.repo.claim(id, ['PROBLEM', 'ASKED'], { status: 'CLOSED', closedNote: input.note, closedAt: this.now() });
    if (!done) throw new ConflictError('This one has already been dealt with');
    return { status: 'CLOSED' };
  }

  private async bookPreferring(actor: AuthUser, request: { diagnosisId: string; preferredDate?: string; customerNote: string }, technicianId: string | null) {
    if (!technicianId) return this.booking.book(actor, request);
    try {
      return await this.booking.book(actor, { ...request, technicianId });
    } catch (error) {
      if (!(error instanceof BadRequestError)) throw error;
      return this.booking.book(actor, request);
    }
  }

  private async claimAnswer(appointmentId: string, data: Parameters<FollowUpRepository['answer']>[1]) {
    if (!(await this.repo.answer(appointmentId, data))) throw new ConflictError('You have already answered this');
  }

  /** "Same part as the earlier job" is only said when the model is sure. Anything else is left as "check". */
  private async addHint(visit: Visit, problem: string) {
    try {
      const language = visit.customer.user.language;
      const english = language === 'en' ? problem : await this.ai.translate(problem, 'en', language);
      const started = Date.now();
      const guess = await this.ai.classifyComplaint(english);
      await recordSingleStep(this.runs, 'FOLLOW_UP', {
        agent: 'Classifier', step: 'classify_complaint', durationMs: Date.now() - started,
        summary: guess.available ? `Check-in problem looks like ${guess.component ?? 'nothing known'}${guess.sure ? '' : ' (not sure)'}.` : 'The classifier was not available.',
        input: { appointmentId: visit.id, serviceType: visit.serviceType, problem: english }, output: { ...guess },
      });
      if (!guess.available) return;
      const skill = (await this.repo.serviceSkill(visit.serviceType)) ?? requirementFor(visit.serviceType).skill;
      const same = guess.sure && !!guess.component && (COMPONENT_SKILLS[guess.component]?.includes(skill) ?? false);
      await this.repo.setHint(visit.id, { hint: same ? 'SAME_PART' : 'CHECK', detail: { component: guess.component, score: guess.score } });
    } catch (error) {
      console.error('No hint for this check-in:', (error as Error).message);
    }
  }

  /** The answer is already saved, so a message that cannot be sent is only logged. */
  private async tell(user: Person, title: string, body: string) {
    try {
      await this.notify(user, title, body);
    } catch (error) {
      console.error('Could not send a check-in message:', (error as Error).message);
    }
  }
}
