import type { Prisma, PrismaClient, ReminderStatus } from '@prisma/client';

export const OPEN: ReminderStatus[] = ['DUE', 'SENT'];
const OPEN_VISIT = ['PENDING', 'CONFIRMED', 'IN_PROGRESS', 'DELAYED'] as const;
const PAPER_DAYS = 365; // only papers from the last year can show recent work

const SERVICE = { select: { id: true, name: true, fault: true, priceFromInr: true, durationMin: true, severity: true, translations: true } } as const;
const RULE = { select: { id: true, trigger: true, everyKm: true, everyMonths: true, fuelTypes: true, leadDays: true, serviceType: SERVICE } } as const;
const SHOWN = {
  id: true, status: true, dueDate: true, dueKm: true, reason: true, valueInr: true, sentAt: true, sendCount: true, evidence: true, appointmentId: true,
  createdAt: true, updatedAt: true, rule: { select: { id: true, serviceType: SERVICE } },
  vehicle: { select: { id: true, make: true, model: true, registrationNo: true, customer: { select: { user: { select: { name: true } } } } } },
} satisfies Prisma.ServiceReminderSelect;

export type ReminderRule = Prisma.MaintenanceRuleGetPayload<typeof RULE>;
export type ReminderCar = Awaited<ReturnType<ReminderRepository['cars']>>[number];
export type ShownReminder = Prisma.ServiceReminderGetPayload<{ select: typeof SHOWN }>;

/** Database access for service reminders. */
export class ReminderRepository {
  constructor(private readonly db: PrismaClient) {}

  rules() {
    return this.db.maintenanceRule.findMany({ where: { active: true, serviceType: { active: true } }, orderBy: { sortOrder: 'asc' }, ...RULE });
  }

  /** Every active customer's cars with what is needed to decide what is due. `customerEmail` limits it to one customer. */
  cars(customerEmail?: string) {
    const since = new Date(Date.now() - PAPER_DAYS * 86_400_000);
    return this.db.vehicle.findMany({
      where: { customer: { user: { status: 'ACTIVE', ...(customerEmail ? { email: customerEmail } : {}) } } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true, make: true, model: true, registrationNo: true, year: true, odometerKm: true, fuelType: true, warrantyExpires: true, createdAt: true,
        customer: { select: { user: { select: { id: true, name: true, email: true, language: true } } } },
        history: { select: { fault: true, performedAt: true } },
        appointments: { select: { id: true, serviceType: true, status: true, slotStart: true } },
        reminders: { select: { id: true, ruleId: true, status: true, sentAt: true, updatedAt: true } },
        documents: {
          where: { type: { in: ['SERVICE_REPORT', 'INVOICE'] }, ocrText: { not: null }, createdAt: { gte: since } },
          orderBy: { createdAt: 'desc' }, take: 4, select: { type: true, title: true, createdAt: true, ocrText: true },
        },
      },
    });
  }

  create(data: Prisma.ServiceReminderUncheckedCreateInput) {
    return this.db.serviceReminder.create({ data, select: { id: true } });
  }

  update(id: string, data: Prisma.ServiceReminderUncheckedUpdateInput) {
    return this.db.serviceReminder.update({ where: { id }, data, select: { id: true } });
  }

  /** Removes an open reminder that is no longer due. Booked and closed ones are kept as history. */
  async remove(id: string) {
    const { count } = await this.db.serviceReminder.deleteMany({ where: { id, status: { in: OPEN } } });
    return count === 1;
  }

  /** Moves a reminder only if it is still open, so two clicks cannot both win. */
  async close(id: string, data: Prisma.ServiceReminderUncheckedUpdateManyInput) {
    const { count } = await this.db.serviceReminder.updateMany({ where: { id, status: { in: OPEN } }, data });
    return count === 1;
  }

  byId(id: string) {
    return this.db.serviceReminder.findUnique({
      where: { id }, select: { ...SHOWN, vehicle: { select: { ...SHOWN.vehicle.select, customerId: true } } },
    });
  }

  /** A customer's open reminders, soonest first. */
  forCustomer(customerId: string) {
    return this.db.serviceReminder.findMany({
      where: { status: { in: OPEN }, vehicle: { customerId } }, orderBy: { dueDate: 'asc' }, select: SHOWN,
    });
  }

  /** The most recent reminders of every kind, for the admin. */
  recent(take = 200) {
    return this.db.serviceReminder.findMany({ orderBy: [{ updatedAt: 'desc' }], take, select: SHOWN });
  }

  /** Value of reminders by status, over all time. */
  totals() {
    return this.db.serviceReminder.groupBy({ by: ['status'], _count: { _all: true }, _sum: { valueInr: true } });
  }

  /** Booked visits that came from a reminder and are now finished: money actually earned. */
  earned(appointmentIds: string[]) {
    if (!appointmentIds.length) return Promise.resolve([]);
    return this.db.appointment.findMany({
      where: { id: { in: appointmentIds }, status: 'COMPLETED' }, select: { id: true, invoice: { select: { totalInr: true } } },
    });
  }

  bookedIds() {
    return this.db.serviceReminder.findMany({ where: { status: 'BOOKED', appointmentId: { not: null } }, select: { appointmentId: true } });
  }

  lastRun() {
    return this.db.agentRun.findFirst({ where: { trigger: 'REMINDERS' }, orderBy: { startedAt: 'desc' }, select: { startedAt: true, logs: { select: { output: true }, take: 1, orderBy: { createdAt: 'desc' } } } });
  }

  /** A diagnosis for a known service, so the normal booking can take it. Nothing is guessed: the customer chose it. */
  async createServiceRequest(c: { customerId: string; vehicleId: string; text: string; language: string; fault: string; severity: string; minutes: number; priceInr: number }) {
    const complaint = await this.db.complaint.create({
      data: {
        customerId: c.customerId, vehicleId: c.vehicleId, text: c.text, language: c.language, state: 'READY', category: 'ROUTINE',
        diagnosis: {
          create: {
            fault: c.fault, severity: c.severity, confidence: 1, estimatedMinutes: c.minutes, estimatedCostInr: c.priceInr,
            explanation: 'Booked from a service reminder.',
            confidenceBreakdown: { classProbability: 1, retrievalAgreement: 1, partFit: 1, raw: 1, calibrated: 1 },
          },
        },
      },
      select: { id: true, diagnosis: { select: { id: true } } },
    });
    return { complaintId: complaint.id, diagnosisId: complaint.diagnosis!.id };
  }

  deleteComplaint(id: string) {
    return this.db.complaint.deleteMany({ where: { id, OR: [{ diagnosis: { is: null } }, { diagnosis: { appointment: { is: null } } }] } });
  }
}

export const OPEN_VISIT_STATUSES: readonly string[] = OPEN_VISIT;
