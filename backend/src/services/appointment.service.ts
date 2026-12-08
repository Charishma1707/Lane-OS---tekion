import type { Prisma } from '@prisma/client';
import { BadRequestError, NotFoundError } from '../errors/AppError';
import type { AppointmentRepository } from '../repositories/appointment.repository';
import type { AuthUser } from '../types/auth';
import type { FileStorage } from '../interfaces/fileStorage';
import { pageMeta, parsePagination } from '../utils/pagination';
import { istDayRange } from '../utils/time';
import { assertCanAccessCustomer, isStaff, NO_MATCH } from './access';
import { presentComplaint, withFileUrls } from './fileLinks';
import { planReasons, publicPlan } from './planReasons';
import { requirementFor } from '../config/serviceCatalog';

const CANCELLABLE = ['PENDING', 'CONFIRMED', 'DELAYED'];

/** Lists, shows and cancels appointments, limited to what the caller may see. */
export class AppointmentService {
  constructor(
    private readonly appointments: AppointmentRepository,
    private readonly files: FileStorage,
    private readonly review?: { release(id: string): Promise<void> },
  ) {}

  async list(actor: AuthUser, query: { date?: string; status?: string; source?: string; page?: number; pageSize?: number }) {
    const pagination = parsePagination(query as Record<string, unknown>, 50);
    const where: Prisma.AppointmentWhereInput = {
      ...this.scope(actor),
      ...(query.status ? { status: query.status as Prisma.AppointmentWhereInput['status'] } : {}),
      ...(query.source ? { source: query.source as Prisma.AppointmentWhereInput['source'] } : {}),
    };
    if (query.date) {
      const { start, end } = istDayRange(new Date(`${query.date}T12:00:00+05:30`));
      where.slotStart = { gte: start, lt: end };
    }
    const [items, total] = await this.appointments.list(where, pagination.skip, pagination.take);
    return { items: items.map((a) => ({ ...a, etaExplanation: publicPlan(a.etaExplanation) })), meta: pageMeta(pagination, total) };
  }

  /** Who may see which appointments. A missing id matches nothing, never everything. */
  private scope(actor: AuthUser): Prisma.AppointmentWhereInput {
    if (isStaff(actor)) return {};
    if (actor.role === 'TECHNICIAN') return { technicianId: actor.technicianId ?? NO_MATCH };
    return { customerId: actor.customerId ?? NO_MATCH };
  }

  /** Staff view of today's walk-ins. */
  async walkInsToday() {
    const range = istDayRange();
    const [items] = await this.appointments.list(
      { source: 'WALK_IN', slotStart: { gte: range.start, lt: range.end } }, 0, 100,
    );
    return items.map((a) => ({ ...a, etaExplanation: publicPlan(a.etaExplanation) }));
  }

  async get(actor: AuthUser, id: string) {
    const appointment = await this.requireVisible(actor, id);
    const { diagnosis, repair } = appointment;
    const skill = (await this.appointments.serviceSkill(appointment.serviceType)) ?? requirementFor(appointment.serviceType).skill;
    return {
      ...appointment,
      etaExplanation: publicPlan(appointment.etaExplanation),
      planReasons: planReasons(appointment.technician, skill, appointment.etaExplanation, appointment.customer?.user?.language),
      diagnosis: diagnosis && { ...diagnosis, complaint: await presentComplaint(this.files, diagnosis.complaint) },
      repair: repair && { ...repair, images: await withFileUrls(this.files, repair.images) },
    };
  }

  private async requireVisible(actor: AuthUser, id: string) {
    const appointment = await this.appointments.findDetail(id);
    if (!appointment) throw new NotFoundError('Appointment');
    if (!(actor.role === 'TECHNICIAN' && actor.technicianId && appointment.technicianId === actor.technicianId)) {
      assertCanAccessCustomer(actor, appointment.customerId);
    }
    return appointment;
  }

  /** Repair timeline: ordered stage events plus technician photos/video. */
  async timeline(actor: AuthUser, id: string) {
    const appointment = await this.requireVisible(actor, id);
    return {
      appointmentId: appointment.id,
      status: appointment.status,
      stage: appointment.repair?.stage ?? null,
      events: appointment.repair?.events ?? [],
      media: await withFileUrls(this.files, appointment.repair?.images ?? []),
      notes: appointment.repair?.notes?.map((n) => ({ id: n.id, text: n.text, createdAt: n.createdAt })) ?? [],
    };
  }

  /** The ETA always comes from the scheduler (stored on the appointment), never from an LLM. */
  async eta(actor: AuthUser, id: string) {
    const appointment = await this.requireVisible(actor, id);
    return {
      appointmentId: appointment.id,
      eta: appointment.eta,
      slotStart: appointment.slotStart,
      explanation: publicPlan(appointment.etaExplanation),
      technician: appointment.technician,
      bay: appointment.bay,
    };
  }

  async cancel(actor: AuthUser, id: string) {
    const appointment = await this.requireVisible(actor, id);
    if (!CANCELLABLE.includes(appointment.status)) {
      throw new BadRequestError(`A ${appointment.status.toLowerCase()} appointment cannot be cancelled`);
    }
    const cancelled = await this.appointments.updateStatus(id, 'CANCELLED');
    // The visit is already cancelled, so a problem returning stock is only logged.
    await this.review?.release(id).catch((error: Error) => console.error('Could not release the parts:', error.message));
    return cancelled;
  }
}
