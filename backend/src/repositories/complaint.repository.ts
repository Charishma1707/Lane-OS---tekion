import type { ComplaintState, MessageKind, MessageSender, Prisma, PrismaClient } from '@prisma/client';
import { FROM_CUSTOMER_DOCUMENT } from '../config/serviceCatalog';
import { ConflictError } from '../errors/AppError';

const COMPLAINT_INCLUDE = {
  images: true,
  messages: { orderBy: { seq: 'asc' }, include: { images: true } },
  vehicle: { select: { id: true, make: true, model: true, registrationNo: true, year: true, odometerKm: true } },
  diagnosis: { include: { parts: { include: { part: true } }, appointment: { select: { id: true, status: true } } } },
} satisfies Prisma.ComplaintInclude;

const INSPECTION_CODE = 'inspection';

export type DiagnosisData = Omit<Prisma.DiagnosisUncheckedCreateInput, 'complaintId' | 'parts'>;

export interface TurnMessage {
  sender: MessageSender;
  kind: MessageKind;
  text: string;
  audioStorageKey?: string;
  createdAt?: Date;
  images?: { url: string; storageKey: string; visionSummary?: string | null }[];
  adoptImageIds?: string[]; // photos saved before messages existed
}

/** Everything one chat turn changes. Without a complaintId a new complaint is created. */
export interface TurnWrite {
  complaintId?: string;
  newId?: string; // id for a new complaint, when the browser chose one
  expectedAnswerCount?: number; // the count this turn was based on
  customerId: string;
  vehicleId: string;
  language?: string;
  audioUrl?: string;
  audioStorageKey?: string;
  transcript?: string;
  text: string;
  context: Prisma.InputJsonValue;
  state: ComplaintState;
  category: string;
  messages: TurnMessage[];
  diagnosis: { data: DiagnosisData; parts: { partId: string; quantity: number; fitScore: number }[] } | null;
}

/** Problem chats: complaints, their messages, diagnoses and the car's repair history. */
export class ComplaintRepository {
  constructor(private readonly db: PrismaClient) {}

  vehicleWithOwner(vehicleId: string) {
    return this.db.vehicle.findUnique({ where: { id: vehicleId }, include: { customer: { include: { user: true } } } });
  }

  /** Corpus for "similar past repairs": this vehicle's own history plus recent repairs across the fleet. */
  async repairCorpus(vehicleId: string) {
    const [own, fleet] = await Promise.all([
      this.db.repairHistory.findMany({ where: { vehicleId }, select: { fault: true, summary: true } }),
      // A service a customer typed in says nothing about how faults are fixed, so it is not learned from.
      this.db.repairHistory.findMany({ where: { summary: { not: FROM_CUSTOMER_DOCUMENT } }, orderBy: { performedAt: 'desc' }, take: 200, select: { fault: true, summary: true } }),
    ]);
    return [...own, ...fleet];
  }

  recentRepairs(vehicleId: string) {
    return this.db.repairHistory.findMany({ where: { vehicleId }, orderBy: { performedAt: 'desc' }, take: 6, select: { fault: true, summary: true, performedAt: true } });
  }

  /** The customer's own papers for this car (repair reports, invoices, warranty) that were read when they were added. */
  carDocuments(vehicleId: string) {
    return this.db.vehicleDocument.findMany({
      where: { vehicleId, type: { in: ['SERVICE_REPORT', 'INVOICE', 'WARRANTY'] }, ocrText: { not: null } },
      orderBy: { createdAt: 'desc' }, take: 4, select: { type: true, title: true, createdAt: true, ocrText: true },
    });
  }

  /** Earlier problems reported for this car. */
  pastComplaints(vehicleId: string, excludeId?: string) {
    return this.db.complaint.findMany({
      where: { vehicleId, ...(excludeId ? { id: { not: excludeId } } : {}) },
      orderBy: { createdAt: 'desc' }, take: 5, select: { text: true, createdAt: true },
    });
  }

  /** What the chat may choose from: the active services plus the inspection visit, one per fault. */
  async intakeServices() {
    const rows = await this.db.serviceType.findMany({ where: { OR: [{ active: true }, { code: INSPECTION_CODE }] }, orderBy: { sortOrder: 'asc' } });
    const seen = new Set<string>();
    return rows.filter((row) => !seen.has(row.fault) && seen.add(row.fault));
  }

  serviceByFault(fault: string) {
    return this.db.serviceType.findFirst({ where: { fault }, orderBy: [{ active: 'desc' }, { sortOrder: 'asc' }] });
  }

  serviceById(id: string) {
    return this.db.serviceType.findUnique({ where: { id } });
  }

  /** Bookable services by id, in the order asked. */
  async activeServicesByIds(ids: string[]) {
    const rows = await this.db.serviceType.findMany({ where: { id: { in: ids }, active: true } });
    return ids.map((id) => rows.find((r) => r.id === id)).filter((r) => r !== undefined);
  }

  /** More services were added to the visit: its time and price grow with them. */
  addToEstimate(diagnosisId: string, minutes: number, priceInr: number) {
    return this.db.diagnosis.update({ where: { id: diagnosisId }, data: { estimatedMinutes: { increment: minutes }, estimatedCostInr: { increment: priceInr } } });
  }

  /**
   * Saves one turn in a single transaction and returns the complaint id.
   * An existing complaint is claimed by its answer count, so two messages sent at once cannot both be saved.
   */
  saveTurn(turn: TurnWrite): Promise<string> {
    return this.db.$transaction(async (tx) => {
      const shared = { text: turn.text, context: turn.context, state: turn.state, category: turn.category };
      let id = turn.complaintId;
      if (id) {
        const claimed = await tx.complaint.updateMany({
          where: { id, answerCount: turn.expectedAnswerCount },
          data: { ...shared, answerCount: (turn.expectedAnswerCount ?? 0) + 1 },
        });
        if (!claimed.count) throw new ConflictError('Your previous message is still being handled. Please send this again.');
        if (await tx.diagnosis.findFirst({ where: { complaintId: id, appointment: { isNot: null } }, select: { id: true } })) {
          throw new ConflictError('This visit is already booked, so the chat is closed.');
        }
      } else {
        const created = await tx.complaint.create({
          data: {
            ...shared, ...(turn.newId ? { id: turn.newId } : {}), customerId: turn.customerId, vehicleId: turn.vehicleId, language: turn.language,
            audioUrl: turn.audioUrl, audioStorageKey: turn.audioStorageKey, transcript: turn.transcript,
          },
        });
        id = created.id;
      }
      const complaintId: string = id;

      const last = await tx.complaintMessage.aggregate({ where: { complaintId }, _max: { seq: true } });
      let seq = last._max.seq ?? 0;
      for (const { images, adoptImageIds, ...message } of turn.messages) {
        const row = await tx.complaintMessage.create({
          data: {
            ...message, complaintId, seq: ++seq,
            ...(images?.length ? { images: { create: images.map((i) => ({ complaintId, url: i.url, storageKey: i.storageKey, visionSummary: i.visionSummary ?? null })) } } : {}),
          },
        });
        if (adoptImageIds?.length) await tx.complaintImage.updateMany({ where: { id: { in: adoptImageIds } }, data: { messageId: row.id } });
      }

      if (turn.diagnosis) {
        await tx.diagnosis.deleteMany({ where: { complaintId, appointment: null } });
        await tx.diagnosis.create({ data: { ...turn.diagnosis.data, complaintId, parts: { create: turn.diagnosis.parts } } });
      }
      return complaintId;
    }, { timeout: 30_000, maxWait: 15_000 });
  }

  findComplaint(id: string) {
    return this.db.complaint.findUnique({ where: { id }, include: COMPLAINT_INCLUDE });
  }

  /** Just enough to list a customer's chats: no messages, photos or signed links, so the list stays fast. */
  chatSummaries(customerId: string) {
    return this.db.complaint.findMany({
      where: { customerId }, orderBy: { createdAt: 'desc' }, take: 50,
      select: {
        id: true, text: true, state: true, createdAt: true,
        vehicle: { select: { id: true, make: true, model: true, registrationNo: true } },
        messages: { orderBy: { seq: 'desc' }, take: 1, select: { createdAt: true } },
        diagnosis: { select: { appointment: { select: { id: true, status: true } } } },
      },
    });
  }

  findDiagnosis(id: string) {
    return this.db.diagnosis.findUnique({
      where: { id },
      include: {
        parts: { include: { part: true } },
        complaint: { include: { vehicle: true, customer: { include: { user: true } } } },
        appointment: true,
      },
    });
  }

  createDocument(data: { customerId: string; url: string; storageKey: string; kind: string; ocrText: string | null }) {
    return this.db.document.create({ data });
  }

  listDocuments(customerId: string) {
    return this.db.document.findMany({ where: { customerId }, orderBy: { createdAt: 'desc' }, take: 50 });
  }
}
