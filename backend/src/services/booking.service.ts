import { traceData } from '../utils/traceClean';
import { randomUUID } from 'node:crypto';
import { INSPECTION_FAULT, SERVICE_BY_FAULT, requirementFor } from '../config/serviceCatalog';
import { BadRequestError, ConflictError, NotFoundError, UpstreamError } from '../errors/AppError';
import type { AiClient } from '../interfaces/aiClient';
import type { ComplaintRepository } from '../repositories/complaint.repository';
import type { TwinRepository } from '../repositories/twin.repository';
import type { WorkflowRepository } from '../repositories/workflow.repository';
import type { TwinJob, WorkflowDecision, WorkflowResponse } from '../types/ai';
import type { AuthUser } from '../types/auth';
import { istDayRange } from '../utils/time';
import { assertCanAccessCustomer } from './access';
import { restrictTo } from './chosenTechnician';
import { currentMinuteOfDay } from './workflow/clock';
import type { NotificationDispatcher } from './notification/notificationDispatcher';
import { translateOrKeep } from './notification/translateOrKeep';
import { TwinSnapshotBuilder } from './workflow/twinSnapshotBuilder';

export interface BookingInput {
  diagnosisId: string;
  preferredDate?: string; // YYYY-MM-DD (IST); defaults to today
  preferredTime?: string; // HH:MM; defaults to as soon as possible
  customerNote?: string; // anything the customer wants the technician to know
  source?: 'ONLINE' | 'WALK_IN';
  technicianId?: string; // the technician the customer asked for
  exactTime?: boolean; // the customer picked this time from the free times: book it or refuse
  extraServices?: { serviceTypeId: string; recommended?: boolean }[]; // more services in the same visit
  mainServiceId?: string; // the service the customer picked from the list (otherwise found from the fault)
}

/** Books an appointment: the Supervisor workflow picks technician, bay and slot with OR-Tools. */
export class BookingService {
  constructor(
    private readonly complaints: ComplaintRepository,
    private readonly twin: TwinRepository,
    private readonly workflow: WorkflowRepository,
    private readonly builder: TwinSnapshotBuilder,
    private readonly ai: AiClient,
    private readonly notifier: NotificationDispatcher,
  ) {}

  async book(actor: AuthUser, input: BookingInput) {
    const diagnosis = await this.complaints.findDiagnosis(input.diagnosisId);
    if (!diagnosis) throw new NotFoundError('Diagnosis');
    const { complaint } = diagnosis;
    assertCanAccessCustomer(actor, complaint.customerId);
    if (diagnosis.appointment) throw new ConflictError('This diagnosis already has an appointment');

    const dealershipId = complaint.customer.user.dealershipId ?? (await this.twin.primaryDealershipId());
    if (!dealershipId) throw new BadRequestError('No dealership is configured');

    const day = istDayRange(input.preferredDate ? new Date(`${input.preferredDate}T12:00:00+05:30`) : new Date());
    const isToday = day.start.getTime() === istDayRange().start.getTime();
    const nowMin = isToday ? currentMinuteOfDay() : 0;
    const inspection = diagnosis.fault === INSPECTION_FAULT;
    // The admin's services decide the name, skill and bay; the built-in table is only a backup.
    const service = (input.mainServiceId ? await this.complaints.serviceById(input.mainServiceId) : null) ?? await this.complaints.serviceByFault(diagnosis.fault);
    const serviceType = service?.name ?? SERVICE_BY_FAULT[diagnosis.fault] ?? (inspection ? 'Inspection' : 'General Service');
    const requirement = service ?? requirementFor(serviceType);
    // More services in the same visit: one technician does them all, so they only make the job longer.
    const extras = await this.extrasFor(input.extraServices, service?.id);
    const extraMinutes = extras.reduce((sum, e) => sum + e.durationMin, 0);
    const extraPrice = extras.reduce((sum, e) => sum + e.priceInr, 0);
    const label = extras.length ? `${serviceType} and ${extras.map((e) => e.name).join(', ')}` : serviceType;

    const job: TwinJob = {
      appointmentId: randomUUID(), label: serviceType, customerName: complaint.customer.user.name, language: complaint.customer.user.language,
      vehicleLabel: `${complaint.vehicle.make} ${complaint.vehicle.model}`, skill: requirement.skill, bayKind: requirement.bayKind,
      durationMin: diagnosis.estimatedMinutes + extraMinutes, status: 'PENDING', techId: null, bayId: null, startMin: null, endMin: null,
      partIds: diagnosis.parts.map((p) => p.partId), partsReadyMin: null, promisedEndMin: null,
      severity: diagnosis.severity, diagnosisConfidence: inspection ? null : diagnosis.confidence,
    };
    const { snapshot, window } = await this.builder.build(dealershipId, day, nowMin, job.partIds);
    const preferredStartMin = this.parseTime(input.preferredTime);

    let planning = { job, snapshot };
    let chosen: string | undefined; // their name, once checked
    if (input.technicianId) {
      const technician = snapshot.technicians.find((t) => t.id === input.technicianId);
      if (!technician) throw new BadRequestError('That technician is not available at this service centre');
      if (!technician.available) throw new BadRequestError(`${technician.name} is not taking bookings right now`);
      // A check-up only finds out what is wrong, so any technician can do it.
      if (!inspection && !technician.skills.includes(requirement.skill)) {
        throw new BadRequestError(`${technician.name} does not do this kind of work. Choose another technician, or leave the choice to us.`);
      }
      chosen = technician.name;
      planning = restrictTo(snapshot, job, technician.id);
    }

    const response = await this.ai.runBooking({
      ...planning, preferredStartMin, customer: { name: complaint.customer.user.name, language: complaint.customer.user.language },
    });
    const decision = this.requireDecision(response);
    const placement = decision.primary?.after;
    if (!placement) {
      if (chosen) throw new BadRequestError(`${chosen} has no free time on that day. Please choose another day.`);
      throw new BadRequestError('No slot could be found for this service. An advisor will contact you.', { reasons: decision.approvalReasons });
    }
    if (input.exactTime && placement.startMin !== preferredStartMin) throw new ConflictError('That time was just taken. Please choose another time.');

    const slotStart = TwinSnapshotBuilder.dateAt(placement.startMin, window);
    const slotEnd = TwinSnapshotBuilder.dateAt(placement.endMin, window);
    // The slot is held, not promised: a technician checks the problem first.
    const appointment = await this.workflow.createBooking({
      id: job.appointmentId, dealershipId, customerId: complaint.customerId, vehicleId: complaint.vehicleId, diagnosisId: diagnosis.id,
      technicianId: placement.techId, bayId: placement.bayId, source: input.source ?? 'ONLINE', status: 'PENDING', workState: 'AWAITING_REVIEW',
      serviceType, slotStart, slotEnd, eta: slotEnd, partsReadyAt: decision.chosenPart ? TwinSnapshotBuilder.dateAt(decision.chosenPart.readyMin, window) : slotStart,
      etaExplanation: this.explanation(decision, !input.technicianId), customerNote: input.customerNote || null,
      ...(input.technicianId ? { reviewDetail: { chosenTechnicianId: input.technicianId } } : {}),
      ...(extras.length ? {
        services: {
          create: [
            { serviceTypeId: service?.id ?? null, name: serviceType, durationMin: diagnosis.estimatedMinutes, priceInr: diagnosis.estimatedCostInr, origin: 'MAIN' },
            ...extras.map(({ id, name, durationMin, priceInr, origin }) => ({ serviceTypeId: id, name, durationMin, priceInr, origin })),
          ],
        },
      } : {}),
    }, `Booked ${inspection ? 'an inspection' : `for ${diagnosis.fault}`}${extras.length ? ` with ${extras.length} more service${extras.length === 1 ? '' : 's'}` : ''}. Waiting for the technician to check.`);
    if (extras.length) await this.complaints.addToEstimate(diagnosis.id, extraMinutes, extraPrice);

    await this.workflow.createRun({
      trigger: 'BOOKING', status: 'COMPLETED', appointmentId: appointment.id, totalMs: response.totalMs,
      steps: [
        { agent: 'Booking', step: 'received', summary: `Asked to book ${serviceType}.`, durationMs: 0, input: traceData({ ...input, job, preferredStartMin }) },
        ...response.steps,
        { agent: 'Booking', step: 'saved', summary: 'Saved the visit and asked the technician to check it.', durationMs: 0, output: traceData({ placement, slotStart, slotEnd, serviceType, decision }) },
      ],
    });

    const { user } = complaint.customer;
    await this.tell(user, 'Booking received', `We have your booking for ${label}. Our technician will check the problem and confirm the time. We will update you here and by email.`);
    await this.askTechnician(placement.techId, label,`${complaint.vehicle.make} ${complaint.vehicle.model}`, slotStart, input.customerNote);
    return {
      appointmentId: appointment.id, status: appointment.status, decision, requiresApproval: true, awaitingReview: true,
      serviceType, slotStart, customerUserId: user.id,
    };
  }

  /** The technician is asked to check the job, with anything the customer wants them to know. */
  private async askTechnician(technicianId: string, serviceType: string, vehicle: string, slotStart: Date, customerNote?: string) {
    try {
      const technician = await this.workflow.technicianUser(technicianId);
      if (!technician?.user) return;
      const when = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(slotStart);
      await this.notifier.notifyUser({
        userId: technician.user.id, userEmail: technician.user.email, title: 'New job to check',
        body: `${serviceType} for ${vehicle}, proposed ${when}.${customerNote ? ` The customer says: "${customerNote}"` : ''} Open the job and approve or correct it.`,
      });
    } catch (error) {
      console.error('Could not notify the technician:', error); // a booking never fails because of a notification
    }
  }

  private async tell(user: { id: string; email: string; language: string }, title: string, body: string) {
    const [t, b] = await translateOrKeep([title, body], user.language, (text, language) => this.ai.translate(text, language));
    await this.notifier.notifyUser({ userId: user.id, userEmail: user.email, title: t, body: b });
  }

  /** The extra services asked for, once each, without the main one; unknown or retired services are refused. */
  private async extrasFor(asked: BookingInput['extraServices'], mainId?: string) {
    const wanted = [...new Map((asked ?? []).filter((a) => a.serviceTypeId !== mainId).map((a) => [a.serviceTypeId, a])).values()];
    if (!wanted.length) return [];
    const rows = await this.complaints.activeServicesByIds(wanted.map((w) => w.serviceTypeId));
    if (rows.length !== wanted.length) throw new BadRequestError('One of the chosen services is no longer offered. Please choose again.');
    return rows.map((row) => ({
      id: row.id, name: row.name, durationMin: row.durationMin, priceInr: row.priceFromInr,
      origin: wanted.find((w) => w.serviceTypeId === row.id)?.recommended ? 'RECOMMENDED' : 'CUSTOMER_ADDED',
    }));
  }

  private requireDecision(response: WorkflowResponse): WorkflowDecision {
    if (response.status === 'FAILED' || !response.decision) throw new UpstreamError('Scheduling failed', { error: response.error });
    return response.decision;
  }

  private parseTime(value?: string): number | undefined {
    if (!value) return undefined;
    const [h, m] = value.split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) throw new BadRequestError('preferredTime must look like 14:30');
    return h * 60 + m;
  }

  /** `preferences`: the technician was ours to choose, so language, rating and workload were weighed. */
  private explanation(decision: WorkflowDecision, preferences: boolean) {
    return { summary: decision.summary, explanation: decision.explanation, solver: decision.solver, chosenPart: decision.chosenPart, confidence: decision.confidence, preferences } as never;
  }
}
