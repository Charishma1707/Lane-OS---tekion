import type { ReminderStatus } from '@prisma/client';
import type { AppLanguage } from '../config/languages';
import { NotFoundError } from '../errors/AppError';
import type { AiClient, MaintenanceReviewResult } from '../interfaces/aiClient';
import { OPEN_VISIT_STATUSES, type ReminderCar, type ReminderRepository, type ReminderRule, type ShownReminder } from '../repositories/reminder.repository';
import type { AuthUser } from '../types/auth';
import { traceData } from '../utils/traceClean';
import type { BookingInput, BookingService } from './booking.service';
import { localise } from './content.service';
import type { RunRecorder } from './recordRun';
import { checkDue, type Due, type DueReason } from './reminders/dueCheck';

const DAY_MS = 86_400_000;
const RESEND_DAYS = 30; // one reminder per car and service a month at most
const TRACED_CARS = 10; // the developer view shows the first few messages in full

type Notify = (user: { id: string; email: string; language: string }, title: string, body: string, emailToo: boolean) => Promise<void>;
interface Options { now?: () => Date; maxSends?: number; skipEmailDomains?: string[] }
interface Found { id: string; rule: ReminderRule; due: Due; send: boolean }

export interface RunSummary { cars: number; due: number; created: number; sent: number; doneElsewhere: number; booked: number; valueInr: number; template: number }

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

/** The reason in plain English, for the message writer. The screens word it themselves in the customer's language. */
export function reasonText(reason: DueReason, overdue: boolean): string {
  if (reason.kind === 'TIME') return `about ${reason.months} months since the last one`;
  if (reason.kind === 'WARRANTY') {
    const ends = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${reason.date}T00:00:00Z`));
    return `the warranty ends on ${ends}, so this is a good time for a full check`;
  }
  return overdue
    ? `the car has done about ${reason.km.toLocaleString('en-IN')} km and it was due at ${reason.dueKm.toLocaleString('en-IN')} km`
    : `the car is close to ${reason.dueKm.toLocaleString('en-IN')} km`;
}

/**
 * Service reminders: finds services that are due on each car, writes a short message and sends it.
 * What is due and its price come from the database and plain arithmetic. The AI service only writes the words and reads the
 * customer's uploaded invoices for work done at another garage, and both are checked there.
 */
export class ReminderService {
  private current: Promise<RunSummary> | null = null;
  private readonly now: () => Date;
  private readonly maxSends: number;
  private readonly skipEmail: string[];

  constructor(
    private readonly repo: ReminderRepository,
    private readonly ai: Pick<AiClient, 'reviewMaintenance'>,
    private readonly booking: Pick<BookingService, 'book'>,
    private readonly notify: Notify,
    private readonly runs?: RunRecorder,
    options: Options = {},
  ) {
    this.now = options.now ?? (() => new Date());
    this.maxSends = options.maxSends ?? 40;
    this.skipEmail = (options.skipEmailDomains ?? []).map((d) => d.trim().toLowerCase()).filter(Boolean);
  }

  get running() {
    return this.current !== null;
  }

  /** Starts a run in the background for the admin's button. Only one runs at a time. */
  start(): { started: boolean } {
    if (this.current) return { started: false };
    this.current = this.run()
      .catch((error: Error) => { console.error('Service reminder run failed:', error.message); return null as never; })
      .finally(() => { this.current = null; });
    return { started: true };
  }

  async lastRunAt() {
    return (await this.repo.lastRun())?.startedAt ?? null;
  }

  async run(options: { customerEmail?: string } = {}): Promise<RunSummary> {
    const started = Date.now();
    const now = this.now();
    const [rules, cars] = await Promise.all([this.repo.rules(), this.repo.cars(options.customerEmail)]);
    const summary: RunSummary = { cars: cars.length, due: 0, created: 0, sent: 0, doneElsewhere: 0, booked: 0, valueInr: 0, template: 0 };
    const traced: { input: unknown; output: unknown }[] = [];

    for (const car of cars) {
      const found = await this.findDue(car, rules, now, summary);
      const toSend = found.filter((f) => f.send);
      if (!toSend.length || summary.sent >= this.maxSends) continue;
      try {
        const result = await this.writeAndSend(car, toSend, now, summary);
        if (traced.length < TRACED_CARS) traced.push(result);
      } catch (error) {
        console.error(`Could not send a service reminder for ${car.registrationNo}:`, (error as Error).message);
      }
    }

    const summaryLine = `Checked ${summary.cars} cars against ${rules.length} service rules: ${summary.due} services due, `
      + `${summary.sent} customers reminded, ${summary.doneElsewhere} already done elsewhere, worth ${rupees(summary.valueInr)} in open bookings.`;
    await this.record(Date.now() - started, rules.length, summary, summaryLine, traced);
    return summary;
  }

  /** What is due on one car. Creates or updates its open reminders and says which ones may be sent now. */
  private async findDue(car: ReminderCar, rules: ReminderRule[], now: Date, summary: RunSummary): Promise<Found[]> {
    const found: Found[] = [];
    for (const rule of rules) {
      const service = rule.serviceType;
      const open = car.reminders.find((r) => r.ruleId === rule.id && (r.status === 'DUE' || r.status === 'SENT'));
      const visit = car.appointments.find((a) => a.serviceType === service.name && OPEN_VISIT_STATUSES.includes(a.status));
      if (visit) {
        // already booked, whichever way: the reminder did its job
        if (open && (await this.repo.close(open.id, { status: 'BOOKED', appointmentId: visit.id }))) summary.booked += 1;
        continue;
      }
      const due = checkDue(
        { trigger: rule.trigger, everyKm: rule.everyKm, everyMonths: rule.everyMonths, fuelTypes: rule.fuelTypes, leadDays: rule.leadDays },
        { odometerKm: car.odometerKm, year: car.year, fuelType: car.fuelType, warrantyExpires: car.warrantyExpires, readingAt: car.createdAt },
        this.lastDone(car, rule), now,
      );
      if (!due) {
        // it was due once, but no longer is (the service was recorded, or the odometer corrected)
        if (open) await this.repo.remove(open.id);
        continue;
      }
      summary.due += 1;
      summary.valueInr += service.priceFromInr;
      const fields = { dueDate: due.dueDate, dueKm: due.dueKm, reason: due.reason, valueInr: service.priceFromInr };
      if (open) {
        await this.repo.update(open.id, fields);
        const send = !open.sentAt || now.getTime() - open.sentAt.getTime() >= RESEND_DAYS * DAY_MS;
        found.push({ id: open.id, rule, due, send });
      } else {
        const { id } = await this.repo.create({ vehicleId: car.id, ruleId: rule.id, status: 'DUE', ...fields });
        summary.created += 1;
        found.push({ id, rule, due, send: true });
      }
    }
    return found;
  }

  /** The latest of: a repair record for this work, a finished visit for this service, or the customer saying it was done. */
  private lastDone(car: ReminderCar, rule: ReminderRule): Date | null {
    const { name, fault } = rule.serviceType;
    const closed: ReminderStatus[] = ['DISMISSED', 'DONE_ELSEWHERE'];
    const dates = [
      ...car.history.filter((h) => h.fault === fault).map((h) => h.performedAt),
      ...car.appointments.filter((a) => a.serviceType === name && a.status === 'COMPLETED').map((a) => a.slotStart),
      ...car.reminders.filter((r) => r.ruleId === rule.id && closed.includes(r.status)).map((r) => r.updatedAt),
    ];
    return dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : null;
  }

  private async writeAndSend(car: ReminderCar, items: Found[], now: Date, summary: RunSummary) {
    const { user } = car.customer;
    const label = `${car.make} ${car.model} (${car.registrationNo})`;
    const request = {
      customerName: user.name, car: label,
      items: items.map(({ id, rule, due }) => ({
        key: id, service: rule.serviceType.name, fault: rule.serviceType.fault, reason: reasonText(due.reason, due.overdue), priceInr: rule.serviceType.priceFromInr,
      })),
      documents: car.documents.map((d) => ({ type: d.type, title: d.title, when: d.createdAt.toISOString().slice(0, 10), text: (d.ocrText ?? '').slice(0, 3000) })),
    };
    let result: MaintenanceReviewResult;
    try {
      result = await this.ai.reviewMaintenance(request);
    } catch {
      result = { doneElsewhere: [], message: this.template(user.name, label, request.items), mode: 'template' };
    }
    if (result.mode === 'template') summary.template += 1;

    for (const done of result.doneElsewhere) {
      const item = items.find((i) => i.id === done.key);
      if (!item) continue;
      await this.repo.update(item.id, { status: 'DONE_ELSEWHERE', evidence: `${done.evidence} (${done.document}, ${done.when})` });
      summary.doneElsewhere += 1;
      summary.due -= 1;
      summary.valueInr -= item.rule.serviceType.priceFromInr;
    }
    const left = items.filter((i) => !result.doneElsewhere.some((d) => d.key === i.id));
    if (left.length && result.message) {
      await this.notify(user, result.message.title, result.message.body, this.mayEmail(user.email));
      for (const item of left) {
        await this.repo.update(item.id, { status: 'SENT', sentAt: now, message: result.message.body, sendCount: { increment: 1 } });
      }
      summary.sent += 1;
    }
    return { input: request, output: result };
  }

  private template(name: string, car: string, items: { service: string; reason: string; priceInr: number }[]) {
    const lines = items.map((i) => `${i.service}: ${i.reason}, from ${rupees(i.priceInr)}.`).join(' ');
    return {
      title: `Service due for your ${car}`,
      body: `Hello ${name}, your ${car} is due for service. ${lines} You can book a time in the app in about two minutes.`,
    };
  }

  private mayEmail(email: string) {
    const domain = email.split('@')[1]?.toLowerCase() ?? '';
    return !!domain && !this.skipEmail.some((d) => domain === d || domain.endsWith(`.${d}`));
  }

  private async record(totalMs: number, rules: number, summary: RunSummary, summaryLine: string, traced: { input: unknown; output: unknown }[]) {
    try {
      await this.runs?.createRun({
        trigger: 'REMINDERS', status: 'COMPLETED', totalMs,
        steps: [
          { agent: 'Reminders', step: 'checked', summary: `Checked ${summary.cars} cars against ${rules} service rules and found ${summary.due + summary.doneElsewhere} services due.`, durationMs: 0, input: traceData({ rules }) },
          ...traced.map((t) => ({ agent: 'Maintenance writer', step: 'wrote', summary: 'Read the papers and wrote the reminder.', durationMs: 0, input: traceData(t.input), output: traceData(t.output) })),
          { agent: 'Reminders', step: 'sent', summary: summaryLine, durationMs: totalMs, output: traceData(summary) },
        ],
      });
    } catch (error) {
      console.error('Could not record the reminder run:', (error as Error).message);
    }
  }

  // ---- customer ----------------------------------------------------------------------------------

  async mine(actor: AuthUser, lang: AppLanguage) {
    if (!actor.customerId) return [];
    const rows = await this.repo.forCustomer(actor.customerId);
    return rows.map((r) => this.shown(r, lang));
  }

  async dismiss(actor: AuthUser, id: string) {
    await this.own(actor, id);
    await this.repo.close(id, { status: 'DISMISSED' });
    return { status: 'DISMISSED' };
  }

  /** Books the reminded service through the normal booking, as if the customer had picked it. */
  async book(actor: AuthUser, id: string, input: Omit<BookingInput, 'diagnosisId'>) {
    const reminder = await this.own(actor, id);
    const service = reminder.rule.serviceType;
    const car = reminder.vehicle;
    const { complaintId, diagnosisId } = await this.repo.createServiceRequest({
      customerId: car.customerId, vehicleId: car.id, text: `${service.name} (service reminder)`, language: 'en',
      fault: service.fault, severity: service.severity, minutes: service.durationMin, priceInr: service.priceFromInr,
    });
    let booked: Awaited<ReturnType<BookingService['book']>>;
    try {
      booked = await this.booking.book(actor, { ...input, diagnosisId });
    } catch (error) {
      await this.repo.deleteComplaint(complaintId).catch((e: Error) => console.error('Could not remove an unbooked service request:', e.message));
      throw error;
    }
    await this.repo.close(id, { status: 'BOOKED', appointmentId: booked.appointmentId });
    return booked;
  }

  private async own(actor: AuthUser, id: string) {
    const reminder = await this.repo.byId(id);
    // someone else's reminder, or one already dealt with, looks the same as one that does not exist
    if (!reminder || !actor.customerId || reminder.vehicle.customerId !== actor.customerId || !['DUE', 'SENT'].includes(reminder.status)) {
      throw new NotFoundError('Reminder');
    }
    return reminder;
  }

  // ---- admin -------------------------------------------------------------------------------------

  async overview(lang: AppLanguage = 'en') {
    const now = this.now();
    const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    const [rows, totals, bookedIds, last] = await Promise.all([this.repo.recent(), this.repo.totals(), this.repo.bookedIds(), this.repo.lastRun()]);
    const earned = await this.repo.earned(bookedIds.map((b) => b.appointmentId!).filter(Boolean));
    const by = (status: ReminderStatus) => totals.find((t) => t.status === status);
    const count = (status: ReminderStatus) => by(status)?._count._all ?? 0;
    const value = (status: ReminderStatus) => by(status)?._sum.valueInr ?? 0;
    const reminded = count('SENT') + count('BOOKED') + count('DISMISSED') + count('DONE_ELSEWHERE');
    return {
      running: this.running,
      lastRunAt: last?.startedAt ?? null,
      lastRun: (last?.logs[0]?.output as Record<string, unknown> | undefined) ?? null,
      totals: {
        openValueInr: value('DUE') + value('SENT'),
        dueThisMonthInr: rows.filter((r) => (r.status === 'DUE' || r.status === 'SENT') && r.dueDate < monthEnd).reduce((sum, r) => sum + r.valueInr, 0),
        open: count('DUE') + count('SENT'),
        sent: count('SENT'),
        booked: count('BOOKED'),
        bookedValueInr: value('BOOKED'),
        earnedInr: earned.reduce((sum, a) => sum + (a.invoice?.totalInr ?? 0), 0),
        doneElsewhere: count('DONE_ELSEWHERE'),
        dismissed: count('DISMISSED'),
        bookingRate: reminded ? count('BOOKED') / reminded : null,
      },
      items: rows.map((r) => ({ ...this.shown(r, lang), status: r.status, sentAt: r.sentAt, sendCount: r.sendCount, evidence: r.evidence, appointmentId: r.appointmentId, customerName: r.vehicle.customer.user.name })),
    };
  }

  private shown(r: ShownReminder, lang: AppLanguage) {
    const service = localise(r.rule.serviceType, lang, ['name']);
    return {
      id: r.id, service: { id: service.id, name: service.name }, reason: r.reason, dueDate: r.dueDate, dueKm: r.dueKm, valueInr: r.valueInr,
      overdue: r.dueDate.getTime() < this.now().getTime(),
      vehicle: { id: r.vehicle.id, label: `${r.vehicle.make} ${r.vehicle.model}`, registrationNo: r.vehicle.registrationNo },
    };
  }
}
