import type { AppLanguage } from '../config/languages';
import { BadRequestError, ConflictError, NotFoundError } from '../errors/AppError';
import type { ServiceLineRepository } from '../repositories/serviceLine.repository';
import type { AuthUser } from '../types/auth';
import { assertCanAccessCustomer } from './access';
import type { BookingInput, BookingService } from './booking.service';
import { localise } from './content.service';
import { translateOrKeep, type Translate } from './notification/translateOrKeep';
import type { ProposeResult } from './review.service';
import type { ChangeReason } from './review.helpers';
import { counts, extrasPrice } from './serviceLines';

type Job = NonNullable<Awaited<ReturnType<ServiceLineRepository['job']>>>;
type Person = { id: string; name: string; email: string; language: string };
type Propose = (appointmentId: string, input: { preferred: Date; reason: ChangeReason }) => Promise<ProposeResult>;

/** How many suggestions to show above the full list. */
const MAX_RECOMMENDED = 4;
const OPEN = ['PENDING', 'CONFIRMED', 'DELAYED', 'IN_PROGRESS'];
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export interface DirectBooking extends Omit<BookingInput, 'diagnosisId' | 'extraServices' | 'mainServiceId'> {
  vehicleId: string;
  services: { serviceTypeId: string; recommended?: boolean }[];
}

/**
 * The services in a visit. Customers pick them from the full list (with suggestions for their car), and the
 * technician can add one during the visit, which the customer accepts or declines.
 */
export class ServiceLineService {
  constructor(
    private readonly repo: ServiceLineRepository,
    private readonly booking: Pick<BookingService, 'book'>,
    private readonly notify: (user: Person, title: string, body: string) => Promise<void>,
    private readonly propose: Propose,
    private readonly translate?: Translate,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * The full list, plus suggestions: services already due on this car first, then ones of the same kind as the
   * main service. Rules only, so the same car always gets the same suggestions.
   */
  async options(actor: AuthUser, input: { vehicleId?: string; diagnosisId?: string }, lang: AppLanguage) {
    let vehicleId = input.vehicleId;
    let mainId: string | null = null;
    if (input.diagnosisId) {
      const diagnosis = await this.repo.diagnosis(input.diagnosisId);
      if (!diagnosis) throw new NotFoundError('Diagnosis');
      this.assertOwner(actor, diagnosis.complaint.customerId, 'Diagnosis');
      vehicleId = diagnosis.complaint.vehicleId;
      mainId = (await this.repo.serviceByFault(diagnosis.fault))?.id ?? null;
    } else if (vehicleId) {
      const vehicle = await this.repo.vehicle(vehicleId);
      if (!vehicle) throw new NotFoundError('Vehicle');
      this.assertOwner(actor, vehicle.customerId, 'Vehicle');
    }

    const [catalogue, due] = await Promise.all([this.repo.catalogue(), vehicleId ? this.repo.dueServiceIds(vehicleId) : Promise.resolve([])]);
    const main = catalogue.find((s) => s.id === mainId);
    const recommended: { id: string; why: 'DUE' | 'RELATED' }[] = [];
    const suggest = (id: string, why: 'DUE' | 'RELATED') => {
      if (id !== mainId && !recommended.some((r) => r.id === id) && recommended.length < MAX_RECOMMENDED) recommended.push({ id, why });
    };
    for (const id of due) if (catalogue.some((s) => s.id === id)) suggest(id, 'DUE');
    if (main) for (const s of catalogue) if (s.category === main.category) suggest(s.id, 'RELATED');

    return {
      mainId: main?.id ?? null,
      recommended,
      services: catalogue.map((row) => {
        const s = localise(row, lang, ['name', 'description', 'category']);
        return { id: s.id, code: s.code, name: s.name, description: s.description, category: s.category, durationMin: s.durationMin, priceFromInr: s.priceFromInr, safetyCritical: s.safetyCritical };
      }),
    };
  }

  /** Booking straight from the services list: the first service leads the visit, the rest are added to it. */
  async book(actor: AuthUser, input: DirectBooking) {
    if (!actor.customerId) throw new BadRequestError('Only customers can book here');
    const vehicle = await this.repo.vehicle(input.vehicleId);
    if (!vehicle || vehicle.customerId !== actor.customerId) throw new NotFoundError('Vehicle');
    const [first, ...rest] = input.services;
    const main = await this.repo.service(first.serviceTypeId);
    if (!main) throw new BadRequestError('This service is no longer offered. Please choose again.');

    const { services: _services, vehicleId: _vehicleId, ...when } = input;
    const { complaintId, diagnosisId } = await this.repo.createServiceRequest({
      customerId: vehicle.customerId, vehicleId: vehicle.id, text: `${main.name} (chosen from the services list)`,
      fault: main.fault, severity: main.severity, minutes: main.durationMin, priceInr: main.priceFromInr,
    });
    try {
      return await this.booking.book(actor, { ...when, diagnosisId, mainServiceId: main.id, extraServices: rest });
    } catch (error) {
      // Nothing was booked, so the request is not kept half-finished.
      await this.repo.deleteComplaint(complaintId).catch((e: Error) => console.error('Could not remove an unbooked service request:', e.message));
      throw error;
    }
  }

  /** The services in a visit, in the reader's language. A visit booked with one service shows just that one. */
  async list(actor: AuthUser, appointmentId: string, lang: AppLanguage) {
    const job = await this.visible(actor, appointmentId);
    const language = actor.role === 'CUSTOMER' ? (job.customer.user.language as AppLanguage) : lang;
    const explained = job.services.filter((l) => l.reason);
    const translated = await translateOrKeep(explained.map((l) => l.reason!), language, actor.role === 'CUSTOMER' ? this.translate : undefined);
    const reasons = new Map(explained.map((l, i) => [l.id, translated[i]]));
    const lines = job.services.map((l) => ({
      id: l.id, serviceTypeId: l.serviceTypeId, name: this.nameOf(l, language), origin: l.origin, approval: l.approval, reason: reasons.get(l.id) ?? null,
      durationMin: l.durationMin, priceInr: l.priceInr, counted: counts(l),
    }));
    if (!lines.some((l) => l.origin === 'MAIN')) {
      const extras = extrasPrice(job.services);
      lines.unshift({
        id: 'main', serviceTypeId: null, name: job.serviceType, origin: 'MAIN', approval: null, reason: null, counted: true,
        durationMin: job.diagnosis?.estimatedMinutes ?? 0, priceInr: Math.max(0, (job.diagnosis?.estimatedCostInr ?? 0) - extras),
      });
    }
    return lines;
  }

  /** The technician (or the desk) adds a service the car needs. The customer is asked before anything changes. */
  async add(actor: AuthUser, appointmentId: string, input: { serviceTypeId: string; reason: string }) {
    const job = await this.require(appointmentId);
    if (actor.role === 'TECHNICIAN' && (!actor.technicianId || actor.technicianId !== job.technicianId)) throw new NotFoundError('Appointment');
    if (!OPEN.includes(job.status)) throw new BadRequestError('Services can only be added to a visit that is not finished');
    const service = await this.repo.service(input.serviceTypeId);
    if (!service) throw new BadRequestError('Choose a service from the list');
    if (job.services.some((l) => l.serviceTypeId === service.id && l.approval !== 'DECLINED')) throw new ConflictError('This service is already part of the visit');

    const line = await this.repo.add({
      appointmentId, serviceTypeId: service.id, name: service.name, durationMin: service.durationMin, priceInr: service.priceFromInr,
      origin: 'TECHNICIAN_ADDED', reason: input.reason.trim(), approval: 'PENDING', addedById: actor.id,
    });
    // Not awaited: the message is slow to send and the technician should not wait for it.
    void this.tell(job.customer.user, 'Please approve an extra service',
      `While working on your ${job.serviceType}, our technician found your car also needs ${service.name}. Why: ${input.reason.trim().replace(/[.\s]+$/, '')}. ` +
      `Price from ${rupees(service.priceFromInr)}, about ${service.durationMin} minutes more. Open the visit to accept or decline.`);
    return { id: line.id, approval: 'PENDING' };
  }

  /** The customer accepts or declines once; the desk can record an answer given on the phone. */
  async answer(actor: AuthUser, appointmentId: string, lineId: string, approve: boolean) {
    const job = await this.visible(actor, appointmentId);
    if (!OPEN.includes(job.status)) throw new BadRequestError('This visit is already finished');
    const line = job.services.find((l) => l.id === lineId && l.approval !== null);
    if (!line) throw new NotFoundError('Service');
    const approval = approve ? 'APPROVED' : 'DECLINED';
    if (!(await this.repo.answer(lineId, appointmentId, { approval, answeredAt: this.now() }))) throw new ConflictError('This has already been answered');

    if (approve && job.diagnosisId) await this.repo.addToEstimate(job.diagnosisId, line.durationMin, line.priceInr);
    // Planning the longer visit and the messages are slow remote calls: the customer is not kept waiting for them.
    void this.afterAnswer(job, line, approve).catch((error: Error) => console.error('Could not finish an accepted service:', error.message));
    return { id: lineId, approval };
  }

  private async afterAnswer(job: Job, line: Job['services'][number], approve: boolean) {
    if (approve) await this.fit(job, line.durationMin);
    const what = `${line.name} for ${job.vehicle.registrationNo} (${job.serviceType})`;
    if (job.technician?.user) {
      await this.tell({ ...job.technician.user, name: job.technician.name }, approve ? 'Extra service accepted' : 'Extra service declined',
        approve ? `${what} is accepted. Please go ahead.` : `${what} was declined. Continue with the booked work only.`);
    }
    for (const admin of await this.repo.admins()) {
      await this.tell(admin, approve ? 'Customer accepted an extra service' : 'Customer declined an extra service', `${what}: ${approve ? 'accepted' : 'declined'}.`);
    }
  }

  /** The visit grows by the accepted service: one already under way finishes later; a future one is planned again. */
  private async fit(job: Job, minutes: number) {
    if (job.status === 'IN_PROGRESS' || job.slotStart <= this.now()) {
      const end = (job.eta && job.eta > job.slotEnd ? job.eta : job.slotEnd).getTime();
      await this.repo.extendVisit(job.id, new Date(end + minutes * 60_000));
      return;
    }
    // The answer is saved either way; a planning problem is only logged and the desk sees the visit.
    await this.propose(job.id, { preferred: job.slotStart, reason: { kind: 'SERVICE_ADDED' } })
      .catch((error: Error) => console.error('Could not plan the longer visit:', error.message));
  }

  private nameOf(line: Job['services'][number], lang: AppLanguage) {
    if (!line.serviceType) return line.name;
    return localise({ name: line.name, translations: line.serviceType.translations }, lang, ['name']).name;
  }

  private assertOwner(actor: AuthUser, customerId: string, what: string) {
    if (actor.role === 'CUSTOMER') {
      try {
        assertCanAccessCustomer(actor, customerId);
      } catch {
        throw new NotFoundError(what);
      }
    }
  }

  private async require(id: string) {
    const job = await this.repo.job(id);
    if (!job) throw new NotFoundError('Appointment');
    return job;
  }

  /** Someone else's visit looks the same as one that does not exist. */
  private async visible(actor: AuthUser, id: string) {
    const job = await this.require(id);
    if (actor.role === 'TECHNICIAN' && actor.technicianId === job.technicianId) return job;
    try {
      assertCanAccessCustomer(actor, job.customerId);
    } catch {
      throw new NotFoundError('Appointment');
    }
    return job;
  }

  private async tell(user: Person, title: string, body: string) {
    try {
      await this.notify(user, title, body);
    } catch (error) {
      console.error('Could not send a service message:', (error as Error).message);
    }
  }
}
