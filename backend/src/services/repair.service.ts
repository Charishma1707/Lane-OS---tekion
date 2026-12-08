import type { RepairStage } from '@prisma/client';
import { BadRequestError, ForbiddenError, NotFoundError } from '../errors/AppError';
import type { AiClient } from '../interfaces/aiClient';
import type { EmailAttachment } from '../interfaces/notificationProvider';
import type { WorkflowRepository } from '../repositories/workflow.repository';
import type { AuthUser } from '../types/auth';
import { billableLines, GST_RATE, holdsRepair, type ExtraPart } from './extraParts';
import { withFileUrl } from './fileLinks';
import { billableServices, extrasPrice } from './serviceLines';
import type { NotificationDispatcher } from './notification/notificationDispatcher';
import { translateOrKeep } from './notification/translateOrKeep';
import type { UploadedFile, UploadService } from './upload.service';

/** Every stage a customer can see, in order. Optional stages (waiting, inspection) are skipped by the plain "advance" button. */
export const STAGE_ORDER: RepairStage[] = [
  'VEHICLE_RECEIVED', 'INSPECTION_STARTED', 'DIAGNOSIS_COMPLETE', 'WAITING_FOR_PARTS', 'WAITING_FOR_APPROVAL',
  'REPAIR_IN_PROGRESS', 'QUALITY_CHECK', 'VEHICLE_READY', 'DELIVERED',
];
const CORE_STAGES: RepairStage[] = ['VEHICLE_RECEIVED', 'DIAGNOSIS_COMPLETE', 'REPAIR_IN_PROGRESS', 'QUALITY_CHECK', 'VEHICLE_READY'];
/** What a technician may set. "Delivered" is for the service desk. */
export const TECHNICIAN_STAGES = new Set<RepairStage>(['INSPECTION_STARTED', 'DIAGNOSIS_COMPLETE', 'WAITING_FOR_PARTS', 'WAITING_FOR_APPROVAL', 'REPAIR_IN_PROGRESS', 'QUALITY_CHECK', 'VEHICLE_READY']);
const WAITING: RepairStage[] = ['WAITING_FOR_PARTS', 'WAITING_FOR_APPROVAL'];

const CUSTOMER_COPY: Record<RepairStage, { title: string; body: (service: string) => string; note: string }> = {
  VEHICLE_RECEIVED: { title: 'Vehicle received', body: (s) => `We have received your vehicle for ${s}.`, note: 'Vehicle received at the service desk.' },
  INSPECTION_STARTED: { title: 'Inspection started', body: (s) => `Our technician has started inspecting your vehicle for ${s}.`, note: 'Inspection started.' },
  DIAGNOSIS_COMPLETE: { title: 'Diagnosis complete', body: (s) => `Diagnosis for ${s} is complete.`, note: 'Diagnosis confirmed and parts reserved.' },
  WAITING_FOR_PARTS: { title: 'Waiting for parts', body: (s) => `Your ${s} is waiting for a part to arrive. We will update you as soon as it does.`, note: 'Waiting for parts.' },
  WAITING_FOR_APPROVAL: { title: 'Waiting for approval', body: (s) => `Your ${s} needs a quick approval from our service team before work continues.`, note: 'Waiting for approval.' },
  REPAIR_IN_PROGRESS: { title: 'Repair in progress', body: (s) => `Our technician has started your ${s}.`, note: 'Technician started the repair.' },
  QUALITY_CHECK: { title: 'Quality check', body: (s) => `Your ${s} is done and under final quality inspection.`, note: 'Repair finished; quality inspection in progress.' },
  VEHICLE_READY: { title: 'Vehicle ready for pickup', body: (s) => `Your ${s} is complete. Your vehicle is ready for pickup.`, note: 'Vehicle is ready for pickup.' },
  DELIVERED: { title: 'Vehicle delivered', body: (s) => `Your vehicle has been handed over after ${s}. Thank you for choosing us.`, note: 'Vehicle delivered to the customer.' },
};

/** An uploaded file as an email attachment. */
export const asAttachment = (file: UploadedFile): EmailAttachment => ({ filename: file.originalname, content: file.buffer, contentType: file.mimetype });

/** Moves a repair through its stages, enforces who may do what, and keeps the customer informed in their own language. */
export class RepairService {
  constructor(
    private readonly workflow: WorkflowRepository,
    private readonly notifier: NotificationDispatcher,
    private readonly uploads: UploadService,
    private readonly ai?: AiClient,
  ) {}

  /** The plain "next step" button used by the service desk: skips optional stages. */
  async advance(actor: AuthUser, appointmentId: string, note?: string) {
    const repair = await this.requireRepair(appointmentId);
    this.assertAssigned(actor, repair.appointment.technicianId);
    const next = CORE_STAGES.find((s) => STAGE_ORDER.indexOf(s) > STAGE_ORDER.indexOf(repair.stage));
    if (!next) throw new BadRequestError('This repair is already complete');
    await this.transition(repair, next, note);
    return { appointmentId, stage: next };
  }

  /**
   * Sets an exact stage. Technicians may use the working stages on their own jobs.
   * Moving forward is always allowed; "waiting" stages may also be entered from earlier working stages (a technician who
   * discovers a missing part goes back to waiting); nothing moves backwards past quality check.
   */
  async setStage(actor: AuthUser, appointmentId: string, stage: RepairStage, note?: string) {
    const repair = await this.requireRepair(appointmentId);
    this.assertAssigned(actor, repair.appointment.technicianId);
    if (actor.role === 'TECHNICIAN' && !TECHNICIAN_STAGES.has(stage)) throw new ForbiddenError('Only the service desk can mark a vehicle as delivered');
    const from = STAGE_ORDER.indexOf(repair.stage);
    const to = STAGE_ORDER.indexOf(stage);
    if (stage === repair.stage) throw new BadRequestError('The repair is already at this stage');
    const reenterWaiting = WAITING.includes(stage) && from < STAGE_ORDER.indexOf('QUALITY_CHECK');
    if (to < from && !reenterWaiting) throw new BadRequestError('A repair cannot go back to an earlier stage');
    await this.transition(repair, stage, note);
    return { appointmentId, stage };
  }

  /** A job the technician has not checked, or the customer has not accepted, is not a job yet. */
  private assertReviewed(workState: string | null, stage: RepairStage) {
    if (workState === 'AWAITING_REVIEW') throw new BadRequestError('Check the job first: approve or correct it');
    if (workState === 'AWAITING_CUSTOMER') throw new BadRequestError('Waiting for the customer to accept the change');
    if (workState === 'WAITING_FOR_PARTS' && STAGE_ORDER.indexOf(stage) >= STAGE_ORDER.indexOf('REPAIR_IN_PROGRESS')) {
      throw new BadRequestError('The part has not arrived yet');
    }
  }

  private async transition(repair: Awaited<ReturnType<RepairService['requireRepair']>>, stage: RepairStage, note?: string) {
    this.assertReviewed(repair.appointment.workState, stage);
    if (STAGE_ORDER.indexOf(stage) >= STAGE_ORDER.indexOf('REPAIR_IN_PROGRESS') && repair.appointment.partRequests?.some(holdsRepair)) {
      throw new BadRequestError('An extra part is waiting for the customer or the service team');
    }
    const copy = CUSTOMER_COPY[stage];
    await this.workflow.advanceRepair(repair.id, stage, note?.trim() || copy.note);
    if (stage === 'REPAIR_IN_PROGRESS') await this.workflow.startAppointment(repair.appointmentId);
    if (stage === 'VEHICLE_READY') await this.complete(repair.appointment);
    const service = repair.appointment.serviceType;
    await this.notifyCustomer(repair.appointment.customer.user, copy.title, copy.body(service) + (note?.trim() ? ` ${note.trim()}` : ''));
  }

  /** Sends an in-app message and an email, translated into the customer's language when needed (English if translation is unavailable). */
  async notifyCustomer(user: { id: string; email: string; language: string }, title: string, body: string, attachments?: EmailAttachment[]) {
    const ai = this.ai;
    const [t, b] = await translateOrKeep([title, body], user.language, ai && ((text, language) => ai.translate(text, language)));
    await this.notifier.notifyUser({ userId: user.id, userEmail: user.email, title: t, body: b, attachments });
  }

  /** Technician photo or video note shown on the customer's live tracking page. */
  async addMedia(actor: AuthUser, appointmentId: string, file: UploadedFile, caption?: string) {
    const repair = await this.requireRepair(appointmentId);
    this.assertAssigned(actor, repair.appointment.technicianId);
    const stored = await this.uploads.saveImage(file, 'repairs');
    const row = await this.workflow.addRepairMedia({ repairId: repair.id, url: stored.url, storageKey: stored.key, kind: 'PHOTO', caption: caption?.trim() || undefined });
    // The photo is already saved, so a problem telling the customer is only logged.
    try {
      const { customer, serviceType } = repair.appointment;
      await this.notifyCustomer(customer.user, 'New photo of your car',
        `A photo was added to your ${serviceType}.${caption?.trim() ? ` ${caption.trim()}` : ''}`, [asAttachment(file)]);
    } catch (error) {
      console.error('Could not send the photo to the customer:', (error as Error).message);
    }
    return withFileUrl(this.uploads.storage, row);
  }

  /** Technicians may only work on repairs assigned to them. */
  private assertAssigned(actor: AuthUser, technicianId: string | null) {
    if (actor.role === 'TECHNICIAN' && (!actor.technicianId || actor.technicianId !== technicianId)) {
      throw new ForbiddenError('This repair is assigned to another technician');
    }
  }

  private async requireRepair(appointmentId: string) {
    const repair = await this.workflow.findRepairByAppointment(appointmentId);
    if (!repair) throw new NotFoundError('Repair');
    return repair;
  }

  private async complete(appointment: {
    id: string; serviceType: string; diagnosis: { estimatedCostInr: number } | null; partRequests?: ExtraPart[];
    services?: { name: string; origin: string; approval: string | null; priceInr: number }[];
  }) {
    // The estimate covers every service in the visit; each extra one gets its own line.
    const services = billableServices(appointment.services ?? []);
    const base = Math.max(0, (appointment.diagnosis?.estimatedCostInr ?? 0) - extrasPrice(appointment.services ?? []));
    const work = [{ description: `Service: ${appointment.serviceType}`, amountInr: base }, ...services, ...billableLines(appointment.partRequests ?? [])];
    const net = work.reduce((sum, line) => sum + line.amountInr, 0);
    const gst = Math.round(net * GST_RATE);
    await this.workflow.completeAppointment(appointment.id, [...work, { description: 'GST 18%', amountInr: gst }], net + gst);
  }
}
