import type { Prisma, RepairStage } from '@prisma/client';
import { toAppLanguage, type AppLanguage } from '../config/languages';
import { INSPECTION_FAULT, SERVICE_BY_FAULT } from '../config/serviceCatalog';
import { BadRequestError, ForbiddenError, NotFoundError, UpstreamError } from '../errors/AppError';
import type { AiClient } from '../interfaces/aiClient';
import type { FileStorage } from '../interfaces/fileStorage';
import type { TechnicianRepository } from '../repositories/technician.repository';
import type { AuthUser } from '../types/auth';
import { istDayRange } from '../utils/time';
import { buildBrief } from './brief';
import { localise } from './content.service';
import { withFileUrl, withFileUrls } from './fileLinks';
import { STAGE_ORDER, TECHNICIAN_STAGES, asAttachment, type RepairService } from './repair.service';
import type { UploadedFile } from './upload.service';
import type { VehicleDocumentService } from './vehicleDocument.service';
import type { PartSourcingService, Sourced } from './partSourcing.service';
import type { ChangeReason, ReviewDetail } from './review.service';
import type { UpdateTechnicianProfileInput } from '../validators/technician.validator';

type Scope = 'today' | 'upcoming' | 'pending' | 'queue' | 'all';
const WAITING: RepairStage[] = ['WAITING_FOR_PARTS', 'WAITING_FOR_APPROVAL'];
const NOT_STARTED: RepairStage[] = ['VEHICLE_RECEIVED', 'INSPECTION_STARTED', 'DIAGNOSIS_COMPLETE'];

/** Words that point to a skill when a technician describes their expertise by voice or text. */
const SKILL_WORDS: Record<string, string[]> = {
  BRAKES: ['brake', 'abs', 'disc', 'caliper'], ELECTRICAL: ['electric', 'wiring', 'battery', 'alternator', 'sensor', 'lighting'],
  AC: [' ac ', 'air condition', 'a/c', 'cooling', 'refrigerant', 'compressor'], TRANSMISSION: ['clutch', 'gearbox', 'transmission', 'gear'],
  SUSPENSION: ['suspension', 'shock', 'bush', 'strut'], ALIGNMENT: ['alignment', 'wheel', 'tyre', 'tire', 'balancing'],
  ENGINE: ['engine', 'tune', 'spark', 'coolant', 'radiator', 'timing', 'turbo'], GENERAL: ['general', 'service', 'maintenance', 'oil'],
};

const timeLabel = (d: Date) => new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(d).toUpperCase();

const dateTimeLabel = (d: Date) => new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(d);
const describeSource = (s: Sourced) => s.source === 'NOT_FOUND' ? `${s.partName}: not found in stock, please arrange it.`
  : s.source === 'IN_HOUSE' ? `${s.partName}: reserved from our own store.`
    : `${s.partName}: reserved at ${s.warehouseName}, ${s.distanceKm} km, expected ${dateTimeLabel(s.expectedAt!)}${s.estimated ? ' (estimate)' : ''}.`;

/** The technician's side of LaneOS: profile, dashboard, jobs, and everything they do on a job. They only ever touch their own work. */
export class TechnicianService {
  constructor(
    private readonly repo: TechnicianRepository,
    private readonly repairs: RepairService,
    private readonly ai: AiClient,
    private readonly documents: VehicleDocumentService,
    private readonly files: FileStorage,
    private readonly sourcing?: PartSourcingService,
    private readonly review?: { partArrived(appointmentId: string): Promise<void>; propose?(appointmentId: string, input: { preferred: Date; reason: ChangeReason }): Promise<unknown> },
    private readonly approval?: { ask(appointmentId: string, requests: { id: string; partName: string; quantity: number; reason: string }[]): Promise<void> },
  ) {}

  private technicianId(actor: AuthUser): string {
    if (!actor.technicianId) throw new ForbiddenError('This account is not linked to a technician profile');
    return actor.technicianId;
  }

  // ------------------------------------------------------------------ profile
  async profile(actor: AuthUser) {
    const profile = await this.repo.profile(this.technicianId(actor));
    if (!profile) throw new NotFoundError('Technician');
    const { photoKey, ...rest } = profile;
    return { ...rest, photoUrl: photoKey ? (await withFileUrl(this.files, { url: '', storageKey: photoKey })).url || null : null };
  }

  async skills(actor: AuthUser) {
    const lang = toAppLanguage((await this.profile(actor)).user?.language);
    return (await this.repo.skills()).map((s) => { const x = localise(s, lang, ['name']); return { code: x.code, name: x.name }; });
  }

  async updateProfile(actor: AuthUser, input: UpdateTechnicianProfileInput) {
    const profile = await this.profile(actor);
    if (input.skills) {
      const valid = new Set((await this.repo.skills()).map((s) => s.code));
      const unknown = input.skills.filter((s) => !valid.has(s));
      if (unknown.length) throw new BadRequestError(`Unknown skill: ${unknown.join(', ')}`);
    }
    if (input.shiftStartMin != null || input.shiftEndMin != null) {
      const start = input.shiftStartMin ?? profile.shiftStartMin;
      const end = input.shiftEndMin ?? profile.shiftEndMin;
      if (end <= start) throw new BadRequestError('Shift must end after it starts');
    }
    const { certifications, ...rest } = input;
    const data: Prisma.TechnicianUpdateInput = { ...rest, ...(certifications ? { certifications: certifications as unknown as Prisma.InputJsonValue } : {}) };
    await this.repo.updateProfile(profile.id, data);
    return this.profile(actor);
  }

  /** Turns "I do brakes and AC work" into skill suggestions the technician can confirm. Nothing is saved here. */
  async suggestSkills(text: string) {
    const lower = ` ${text.toLowerCase().replace(/[^a-z/]+/g, ' ')} `;
    const available = new Set((await this.repo.skills()).map((s) => s.code));
    const suggested = Object.entries(SKILL_WORDS).filter(([code, words]) => available.has(code) && words.some((w) => lower.includes(w))).map(([code]) => code);
    return { text, suggestedSkills: suggested };
  }

  async suggestSkillsFromVoice(actor: AuthUser, audio: UploadedFile) {
    this.technicianId(actor);
    const heard = await this.ai.transcribe(audio.buffer, audio.originalname, audio.mimetype.split(';')[0]);
    if (!heard.text) throw new UpstreamError('I could not hear that clearly. Please try again or type it.');
    return this.suggestSkills(heard.text);
  }

  // ------------------------------------------------------------------ dashboard and job lists
  private present(a: Awaited<ReturnType<TechnicianRepository['jobs']>>[number]) {
    return {
      id: a.id, serviceType: a.serviceType, status: a.status, slotStart: a.slotStart, slotEnd: a.slotEnd, stage: a.repair?.stage ?? null, workState: a.workState,
      customerName: a.customer.user.name, customerLanguage: a.customer.user.language,
      vehicle: { label: `${a.vehicle.make} ${a.vehicle.model} ${a.vehicle.year}`, registrationNo: a.vehicle.registrationNo },
      bay: a.bay?.code ?? null,
      fault: a.diagnosis?.fault ?? null, severity: a.diagnosis?.severity ?? null, confidence: a.diagnosis && a.diagnosis.fault !== INSPECTION_FAULT ? a.diagnosis.confidence : null,
    };
  }

  private bucket(jobs: ReturnType<TechnicianService['present']>[], scope: Scope, range: { start: Date; end: Date }) {
    const open = (j: { status: string }) => !['CANCELLED', 'COMPLETED'].includes(j.status);
    switch (scope) {
      case 'today': return jobs.filter((j) => j.slotStart >= range.start && j.slotStart < range.end && j.status !== 'CANCELLED');
      case 'upcoming': return jobs.filter((j) => j.slotStart >= range.end && open(j));
      case 'pending': return jobs.filter((j) => open(j) && (j.workState === 'AWAITING_REVIEW' || j.status === 'DELAYED' || (j.stage && WAITING.includes(j.stage))));
      case 'queue': return jobs.filter((j) => open(j) && j.slotStart < range.end && (!j.stage || NOT_STARTED.includes(j.stage)));
      default: return jobs.filter((j) => j.status !== 'CANCELLED');
    }
  }

  async jobs(actor: AuthUser, scope: Scope) {
    const jobs = (await this.repo.jobs(this.technicianId(actor))).map((a) => this.present(a));
    return this.bucket(jobs, scope, istDayRange());
  }

  async dashboard(actor: AuthUser) {
    const [profile, all] = await Promise.all([this.profile(actor), this.repo.jobs(this.technicianId(actor))]);
    const jobs = all.map((a) => this.present(a));
    const range = istDayRange();
    const today = this.bucket(jobs, 'today', range);
    return {
      technician: { id: profile.id, name: profile.name, status: profile.status, skills: profile.skills },
      counts: {
        today: today.length,
        done: today.filter((j) => j.status === 'COMPLETED' || (j.stage && ['VEHICLE_READY', 'DELIVERED'].includes(j.stage))).length,
        upcoming: this.bucket(jobs, 'upcoming', range).length, pending: this.bucket(jobs, 'pending', range).length, queue: this.bucket(jobs, 'queue', range).length,
      },
      today, upcoming: this.bucket(jobs, 'upcoming', range).slice(0, 6), pending: this.bucket(jobs, 'pending', range), queue: this.bucket(jobs, 'queue', range),
    };
  }

  // ------------------------------------------------------------------ one job
  private async requireOwnJob(actor: AuthUser, id: string) {
    const technicianId = this.technicianId(actor);
    const job = await this.repo.job(id);
    if (!job) throw new NotFoundError('Job');
    if (job.technicianId !== technicianId) throw new ForbiddenError('This job is assigned to another technician');
    return job;
  }

  async job(actor: AuthUser, id: string) {
    const job = await this.requireOwnJob(actor, id);
    const [[pastVisits, pastRepairs], documents, procedure] = await Promise.all([
      this.repo.vehicleHistory(job.vehicleId, job.id),
      this.documents.list(actor, job.vehicleId, { pageSize: 50 }).then((r) => r.items),
      job.diagnosis ? this.ai.searchKnowledge(`${job.diagnosis.fault} repair procedure`, { type: 'service-manual' }, 2).catch(() => []) : Promise.resolve([]),
    ]);
    const stage = job.repair?.stage ?? 'VEHICLE_RECEIVED';
    const from = STAGE_ORDER.indexOf(stage);
    const allowedNextStages = [...TECHNICIAN_STAGES].filter((s) => s !== stage && (STAGE_ORDER.indexOf(s) > from || (WAITING.includes(s) && from < STAGE_ORDER.indexOf('QUALITY_CHECK'))));
    const { user } = job.customer;
    const [complaintImages, repairImages] = await Promise.all([
      withFileUrls(this.files, job.diagnosis?.complaint.images ?? []),
      withFileUrls(this.files, job.repair?.images ?? []),
    ]);
    return {
      id: job.id, serviceType: job.serviceType, status: job.status, slotStart: job.slotStart, slotEnd: job.slotEnd, bay: job.bay,
      workState: job.workState,
      change: (job.reviewDetail as ReviewDetail | null)?.change ?? null, // a proposed new time and why, while the customer decides
      // Nothing can be moved forward until the job has been checked and accepted.
      stage, allowedNextStages: ['AWAITING_REVIEW', 'AWAITING_CUSTOMER'].includes(job.workState ?? '') ? [] : STAGE_ORDER.filter((s) => allowedNextStages.includes(s)),
      customer: { name: user.name, phone: user.phone, language: user.language },
      vehicle: job.vehicle,
      customerNote: job.customerNote,
      brief: job.diagnosis ? buildBrief({
        fault: job.diagnosis.fault, confidence: job.diagnosis.confidence, severity: job.diagnosis.severity, explanation: job.diagnosis.explanation,
        alternatives: job.diagnosis.alternatives as { fault: string; probability: number }[] | null,
        context: job.diagnosis.complaint.context as Record<string, unknown> | null, safetyWarning: job.diagnosis.safetyWarning,
        complaintText: job.diagnosis.complaint.text, transcript: job.diagnosis.complaint.transcript, customerNote: job.customerNote,
        photoCount: job.diagnosis.complaint.images.length,
        parts: job.diagnosis.parts.map((p) => ({ name: p.part.name, quantity: p.quantity, safetyCritical: p.part.safetyCritical })),
        procedure, vehicle: job.vehicle,
      }) : null,
      outcome: job.repair?.outcomeAt ? { actualFault: job.repair.actualFault, predictedFault: job.repair.predictedFault, correct: job.repair.predictionCorrect, note: job.repair.outcomeNote } : null,
      faultOptions: Object.keys(SERVICE_BY_FAULT),
      complaint: job.diagnosis ? { text: job.diagnosis.complaint.text, transcript: job.diagnosis.complaint.transcript, language: job.diagnosis.complaint.language, images: complaintImages } : null,
      diagnosis: job.diagnosis && {
        fault: job.diagnosis.fault, severity: job.diagnosis.severity, confidence: job.diagnosis.confidence, explanation: job.diagnosis.explanation,
        estimatedMinutes: job.diagnosis.estimatedMinutes, requiresApproval: job.diagnosis.requiresApproval,
        parts: job.diagnosis.parts.map((p) => ({ id: p.id, name: p.part.name, sku: p.part.sku, quantity: p.quantity, safetyCritical: p.part.safetyCritical })),
      },
      history: { visits: pastVisits, repairs: pastRepairs },
      documents, procedure,
      repair: job.repair && { events: job.repair.events, images: repairImages, notes: job.repair.notes },
      partRequests: job.partRequests,
      partOptions: (await this.sourcing?.options(job.vehicle.model))?.map((p) => p.name) ?? [],
    };
  }

  /** The technician records what the problem really was. It trains nothing automatically, but it measures the AI and feeds the car's history. */
  async recordOutcome(actor: AuthUser, id: string, input: { actualFault: string; note?: string }) {
    const job = await this.requireOwnJob(actor, id);
    if (!job.repair) throw new BadRequestError('This job has no repair record yet');
    // Compare with what was first diagnosed, even if the review has since corrected it.
    const predicted = (job.reviewDetail as ReviewDetail | null)?.original?.fault ?? job.diagnosis?.fault ?? null;
    // An inspection named no fault, so it counts neither for nor against the assistant.
    const correct = predicted && predicted !== INSPECTION_FAULT ? predicted.trim().toLowerCase() === input.actualFault.trim().toLowerCase() : null;
    return this.repo.saveOutcome({
      repairId: job.repair.id, vehicleId: job.vehicleId, predictedFault: predicted, actualFault: input.actualFault.trim(), correct,
      note: input.note?.trim() || null, summary: [job.diagnosis?.complaint.text.slice(0, 160), input.note?.trim()].filter(Boolean).join(' | ') || input.actualFault,
      costInr: job.diagnosis?.estimatedCostInr ?? 0,
    });
  }

  async setStage(actor: AuthUser, id: string, stage: RepairStage, note?: string) {
    await this.requireOwnJob(actor, id);
    return this.repairs.setStage(actor, id, stage, note);
  }

  async addNote(actor: AuthUser, id: string, text: string, visibleToCustomer: boolean) {
    const job = await this.requireOwnJob(actor, id);
    if (!job.repair) throw new BadRequestError('This job has no repair record yet');
    const note = await this.repo.addNote(job.repair.id, actor.id, text, visibleToCustomer);
    if (visibleToCustomer) await this.repairs.notifyCustomer(job.customer.user, 'A note from your technician', text);
    return note;
  }

  async requestParts(actor: AuthUser, id: string, items: { partName: string; quantity: number; reason: string }[]) {
    const job = await this.requireOwnJob(actor, id);
    const requests = await this.repo.createPartRequests(id, actor.id, items);
    if (job.repair && job.repair.stage !== 'WAITING_FOR_PARTS') {
      await this.repairs.setStage(actor, id, 'WAITING_FOR_PARTS', `Needs additional parts: ${items.map((i) => i.partName).join(', ')}.`).catch(() => undefined);
    }
    const list = items.map((i) => `${i.quantity} x ${i.partName}`).join(', ');
    // Set the parts aside straight away. A sourcing problem never loses the request: the admin still sees it.
    const sourced: Sourced[] = [];
    for (const request of requests) {
      const result = await this.sourcing?.source(request, { dealershipId: job.dealershipId, vehicleModel: job.vehicle.model })
        .catch((error: Error) => { console.error('Part sourcing failed:', error.message); return undefined; });
      sourced.push(result ?? { partName: request.partName, source: 'NOT_FOUND' });
    }
    const times = sourced.map((s) => s.expectedAt?.getTime());
    const arrival = sourced.length && times.every(Boolean) ? new Date(Math.max(...(times as number[]))) : null;
    // The customer is asked to approve; without that service they are only told.
    if (this.approval) await this.approval.ask(id, requests);
    else await this.repairs.notifyCustomer(job.customer.user, 'Additional parts needed', `While working on your ${job.serviceType}, our technician found that ${list} is also needed. ${arrival ? `We expect to have it by ${dateTimeLabel(arrival)}.` : 'We are arranging it'} We will tell you if your timing changes.`);
    await this.replanIfLate(job, sourced);
    const technician = await this.profile(actor);
    for (const admin of await this.repo.admins()) {
      await this.repairs.notifyCustomer(admin, 'Additional parts requested', `${technician.name} needs ${list} for ${job.vehicle.registrationNo} (${job.serviceType}). Reason: ${items[0].reason}. ${sourced.map(describeSource).join(' ')}`);
    }
    return requests;
  }

  /**
   * A part that arrives after the visit needs it (its start, or its end once work is under way) moves the visit to the
   * next free time after the part is here, and the customer is asked to accept it or pick another day.
   */
  private async replanIfLate(job: { id: string; slotStart: Date; slotEnd: Date }, sourced: Sourced[]) {
    const latest = sourced.filter((s) => s.expectedAt).sort((a, b) => b.expectedAt!.getTime() - a.expectedAt!.getTime())[0];
    if (!latest?.expectedAt || !this.review?.propose) return;
    const neededBy = job.slotStart <= new Date() ? job.slotEnd : job.slotStart;
    if (latest.expectedAt <= neededBy) return;
    const reason: ChangeReason = {
      kind: 'PART_LATE', part: latest.partName, from: latest.warehouseName ?? 'our own store', arrivesAt: latest.expectedAt.toISOString(),
    };
    await this.review.propose(job.id, { preferred: latest.expectedAt, reason })
      .catch((error: Error) => console.error('Could not give the visit a new time:', error.message));
  }

  /** The service desk marks a part as arrived, or cancels it and returns the stock. The technician is told. */
  async decidePart(requestId: string, action: 'ARRIVED' | 'REJECTED') {
    if (!this.sourcing) throw new BadRequestError('Part sourcing is not available');
    const request = await this.sourcing.decide(requestId, action);
    const user = request.appointment.technician?.user;
    if (user) {
      await this.repairs.notifyCustomer(user, action === 'ARRIVED' ? 'Part has arrived' : 'Part request cancelled',
        `${request.quantity} x ${request.partName} for ${request.appointment.vehicle.registrationNo} ${action === 'ARRIVED' ? 'is ready for you.' : 'was cancelled by the service desk.'}`);
    }
    // A cancelled request is settled too: without this a job waiting for that part would wait forever.
    await this.review?.partArrived(request.appointmentId).catch((error: Error) => console.error('Could not re-check the job:', error.message));
    return { id: requestId, status: action };
  }

  async changeEta(actor: AuthUser, id: string, input: { newEnd?: Date; addMinutes?: number; reason: string }) {
    const job = await this.requireOwnJob(actor, id);
    const newEnd = input.newEnd ?? new Date(job.slotEnd.getTime() + (input.addMinutes ?? 0) * 60_000);
    if (newEnd <= job.slotStart) throw new BadRequestError('The new completion time must be after the job starts');
    const stage = job.repair?.stage ?? 'VEHICLE_RECEIVED';
    await this.repo.updateEnd(id, newEnd, job.repair?.id, stage, `Estimated completion is now ${timeLabel(newEnd)}. ${input.reason}`);
    await this.repairs.notifyCustomer(job.customer.user, 'New estimated completion time', `Your ${job.serviceType} is now expected to be ready around ${timeLabel(newEnd)}. Reason: ${input.reason}`);
    return { appointmentId: id, slotEnd: newEnd };
  }

  async messageCustomer(actor: AuthUser, id: string, text: string) {
    const job = await this.requireOwnJob(actor, id);
    await this.repairs.notifyCustomer(job.customer.user, 'Message from your technician', text);
    return { sent: true };
  }

  async addPhoto(actor: AuthUser, id: string, file: UploadedFile, caption?: string) {
    await this.requireOwnJob(actor, id);
    return this.repairs.addMedia(actor, id, file, caption);
  }

  async addInspectionReport(actor: AuthUser, id: string, file: UploadedFile, title?: string) {
    const job = await this.requireOwnJob(actor, id);
    const document = await this.documents.upload(actor, job.vehicleId, file, { type: 'INSPECTION_REPORT', title });
    try {
      await this.repairs.notifyCustomer(job.customer.user, 'New report for your car',
        `Your technician added a report for your ${job.serviceType}. You can also open it under My vehicles, Documents.`, [asAttachment(file)]);
    } catch (error) {
      console.error('Could not send the report to the customer:', (error as Error).message);
    }
    return document;
  }
}

export type { AppLanguage };
