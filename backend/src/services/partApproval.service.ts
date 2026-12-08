import { BadRequestError, ConflictError, NotFoundError } from '../errors/AppError';
import type { FileStorage } from '../interfaces/fileStorage';
import type { PartApprovalRepository } from '../repositories/partApproval.repository';
import type { AuthUser } from '../types/auth';
import { assertCanAccessCustomer } from './access';
import { priceOf } from './extraParts';
import { withFileUrl } from './fileLinks';
import { translateOrKeep, type Translate } from './notification/translateOrKeep';
import { matchPart, type PartSourcingService } from './partSourcing.service';
import type { UploadService, UploadedFile } from './upload.service';

type Job = NonNullable<Awaited<ReturnType<PartApprovalRepository['job']>>>;
type Person = Job['customer']['user'];

export interface NewRequest { id: string; partName: string; quantity: number; reason: string }

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** The customer says yes or no to an extra part, hearing why from the technician. The admin gets the answer. */
export class PartApprovalService {
  constructor(
    private readonly repo: PartApprovalRepository,
    private readonly notify: (user: Person, title: string, body: string) => Promise<void>,
    private readonly sourcing: Pick<PartSourcingService, 'decide'>,
    private readonly uploads: Pick<UploadService, 'saveAudio'>,
    private readonly files: FileStorage,
    private readonly translate?: Translate,
    private readonly now: () => Date = () => new Date(),
    private readonly settled?: (appointmentId: string) => Promise<void>,
  ) {}

  /** Saves today's list price (none when the part is not in the list) and asks the customer. */
  async ask(appointmentId: string, requests: NewRequest[]) {
    const job = await this.require(appointmentId);
    const prices = await this.repo.prices(job.vehicle.model);
    const lines: string[] = [];
    for (const request of requests) {
      const part = matchPart(request.partName, prices);
      await this.repo.ask(request.id, part?.unitPriceInr ?? null);
      const total = priceOf(part?.unitPriceInr ?? null, request.quantity).totalInr;
      lines.push(`${request.quantity} x ${part?.name ?? request.partName}. Why: ${request.reason.replace(/[.\s]+$/, '')}. ${total === null ? 'The price will be confirmed by our service team.' : `Price ${rupees(total)} including GST.`}`);
    }
    await this.tell(job.customer.user, 'Please approve an extra part',
      `While working on your ${job.serviceType}, our technician found more is needed. ${lines.join(' ')} Open the visit to hear the reason and approve or decline.`);
  }

  async list(actor: AuthUser, appointmentId: string) {
    const job = await this.visible(actor, appointmentId);
    const asked = job.partRequests.filter((p) => p.approval !== null);
    const language = actor.role === 'CUSTOMER' ? job.customer.user.language : 'en';
    const reasons = await translateOrKeep(asked.map((p) => p.reason), language, this.translate);
    return Promise.all(asked.map(async (p, i) => ({
      id: p.id, partName: p.partName, quantity: p.quantity, reason: reasons[i],
      approval: p.status === 'REJECTED' ? 'DROPPED' : p.approval, ...priceOf(p.unitPriceInr, p.quantity),
      voiceUrl: p.voiceKey ? (await withFileUrl(this.files, { url: '', storageKey: p.voiceKey })).url || null : null,
      technician: job.technician?.name ?? null,
    })));
  }

  /** A customer answers once. An admin records what was said on the phone, also after a no. */
  async answer(actor: AuthUser, appointmentId: string, requestId: string, input: { approve: boolean; priceInr?: number }) {
    const job = await this.visible(actor, appointmentId);
    if (job.status === 'CANCELLED') throw new BadRequestError('This visit was cancelled');
    const request = this.requestOf(job, requestId);
    const admin = actor.role === 'ADMIN';
    const given = admin && request.unitPriceInr === null ? input.priceInr : undefined;
    if (input.approve && request.unitPriceInr === null && given === undefined) {
      throw new BadRequestError(admin ? 'Enter the price agreed with the customer' : 'The price is not confirmed yet. Our service team will contact you.');
    }
    const approval = input.approve ? 'APPROVED' : 'DECLINED';
    const changed = await this.repo.answer(requestId, admin ? ['PENDING', 'DECLINED'] : ['PENDING'], {
      approval, answeredAt: this.now(), ...(given !== undefined ? { unitPriceInr: given } : {}),
    });
    if (!changed) throw new ConflictError('This has already been answered');

    const what = `${request.quantity} x ${request.partName} for ${job.vehicle.registrationNo} (${job.serviceType})`;
    for (const user of await this.repo.admins()) {
      await this.tell({ ...user, name: 'Admin' }, input.approve ? 'Customer approved an extra part' : 'Customer declined an extra part',
        input.approve ? `${what}: approved.` : `${what}: declined. The job is on hold. Open the appointment to decide.`);
    }
    if (job.technician?.user) {
      await this.tell({ ...job.technician.user, name: job.technician.name }, input.approve ? 'Extra part approved' : 'Extra part declined',
        input.approve ? `${what} is approved.` : `${what} was declined. Wait for the service team before continuing.`);
    }
    if (input.approve) await this.reschedule(appointmentId);
    return { id: requestId, approval };
  }

  /** The admin's decision after a no (or no answer): finish the booked work without this part. */
  async drop(appointmentId: string, requestId: string) {
    const job = await this.require(appointmentId);
    const request = this.requestOf(job, requestId);
    if (!(await this.repo.answer(requestId, ['PENDING', 'DECLINED'], { approval: 'DROPPED', answeredAt: this.now() }))) {
      throw new ConflictError('This has already been settled');
    }
    await this.sourcing.decide(requestId, 'REJECTED').catch((e: Error) => console.error('Could not release the part:', e.message));
    const what = `${request.quantity} x ${request.partName}`;
    await this.tell(job.customer.user, 'We will continue without the extra part', `Your ${job.serviceType} will be finished without ${what}. You will not be charged for it.`);
    if (job.technician?.user) {
      await this.tell({ ...job.technician.user, name: job.technician.name }, 'Continue without the part', `Finish ${job.vehicle.registrationNo} without ${what}.`);
    }
    await this.reschedule(appointmentId);
    return { id: requestId, approval: 'DROPPED' };
  }

  /** The technician explains in their own voice; the customer can play it. */
  async addVoice(actor: AuthUser, appointmentId: string, requestId: string, file: UploadedFile) {
    const job = await this.require(appointmentId);
    if (!actor.technicianId || job.technicianId !== actor.technicianId) throw new NotFoundError('Appointment');
    this.requestOf(job, requestId);
    const { key } = await this.uploads.saveAudio(file);
    await this.repo.setVoice(requestId, key);
    return { id: requestId };
  }

  /** The answer is saved either way; a planning problem is only logged. */
  private async reschedule(appointmentId: string) {
    await this.settled?.(appointmentId).catch((error: Error) => console.error('Could not reschedule the repair:', error.message));
  }

  private requestOf(job: Job, id: string) {
    const request = job.partRequests.find((p) => p.id === id && p.approval !== null && p.status !== 'REJECTED');
    if (!request) throw new NotFoundError('Part request');
    return request;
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
      console.error('Could not send a part message:', (error as Error).message);
    }
  }
}
