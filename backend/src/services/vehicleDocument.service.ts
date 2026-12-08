import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { Prisma, VehicleDocumentType } from '@prisma/client';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, UpstreamError } from '../errors/AppError';
import type { AiClient } from '../interfaces/aiClient';
import type { FileStorage } from '../interfaces/fileStorage';
import type { VehicleDocumentRepository } from '../repositories/vehicleDocument.repository';
import type { VehicleService } from './vehicle.service';
import type { AuthUser } from '../types/auth';
import { pageMeta, parsePagination } from '../utils/pagination';
import type { UploadedFile } from './upload.service';
import { matchVehicle } from '../utils/documentMatch';
import { judgeDocument, type PaperFields, type Refusal, type Verdict } from '../utils/documentCheck';
import { type RunRecorder, recordSingleStep } from './recordRun';

export const DOCUMENT_TYPES: VehicleDocumentType[] = ['SERVICE_REPORT', 'INVOICE', 'WARRANTY', 'INSURANCE', 'REGISTRATION', 'INSPECTION_REPORT', 'IMAGE', 'OTHER'];
const ALLOWED_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
/** What a customer may add: papers from earlier visits that the chat can learn from. Each one is read and checked against the car. */
export const CUSTOMER_DOCUMENT_TYPES: VehicleDocumentType[] = ['SERVICE_REPORT', 'INVOICE', 'WARRANTY'];
const READABLE_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const MAX_TEXT = 20_000;
/** How each kind of paper is named in a message to the customer. */
const PAPER_NAME: Record<string, string> = {
  INVOICE: 'an invoice', SERVICE_REPORT: 'a service report', WARRANTY: 'a warranty paper',
  INSURANCE: 'an insurance policy', REGISTRATION: 'a registration certificate (RC)',
};
const EXTENSION: Record<string, string> = { 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx' };

/** A vehicle's document library: previous service reports, invoices, warranty, insurance, registration, inspections and photos. */
export class VehicleDocumentService {
  constructor(
    private readonly documents: VehicleDocumentRepository,
    private readonly vehicles: VehicleService,
    private readonly storage: FileStorage,
    private readonly ai?: Pick<AiClient, 'ocr'> & Partial<Pick<AiClient, 'checkDocument'>>,
    private readonly runs?: RunRecorder,
  ) {}

  async list(actor: AuthUser, vehicleId: string, query: Record<string, unknown>) {
    await this.vehicles.get(actor, vehicleId); // also enforces ownership
    const pagination = parsePagination(query, 50);
    const search = typeof query.q === 'string' ? query.q.trim() : '';
    const where: Prisma.VehicleDocumentWhereInput = {
      vehicleId,
      ...(DOCUMENT_TYPES.includes(query.type as VehicleDocumentType) ? { type: query.type as VehicleDocumentType } : {}),
      ...(search ? { OR: [{ title: { contains: search, mode: 'insensitive' } }, { ocrText: { contains: search, mode: 'insensitive' } }] } : {}),
    };
    const [items, total] = await this.documents.list(where, pagination.skip, pagination.take);
    return { items: await Promise.all(items.map((d) => this.present(d))), meta: pageMeta(pagination, total) };
  }

  async upload(actor: AuthUser, vehicleId: string, file: UploadedFile, input: { type: VehicleDocumentType; title?: string }, source: 'UPLOAD' | 'ASSISTANT' | 'TECHNICIAN' = 'UPLOAD') {
    const vehicle = await this.vehicles.get(actor, vehicleId);
    if (actor.role === 'TECHNICIAN') {
      if (!['INSPECTION_REPORT', 'IMAGE', 'SERVICE_REPORT'].includes(input.type)) throw new ForbiddenError('Technicians can add inspection reports, service reports and photos');
      source = 'TECHNICIAN';
    }
    const mime = file.mimetype.split(';')[0];
    let checked: Awaited<ReturnType<VehicleDocumentService['readAndCheck']>> | undefined;
    if (actor.role === 'CUSTOMER') checked = await this.readAndCheck(vehicle, file, mime, input.type);
    else if (!ALLOWED_MIME.has(mime)) throw new BadRequestError('Upload a PDF, image (JPG, PNG, WebP) or Word document');
    const key = `vehicles/${vehicleId}/${randomUUID()}${EXTENSION[mime] ?? path.extname(file.originalname)}`;
    await this.storage.put(key, file.buffer, mime);
    const created = await this.documents.create({
      vehicleId, customerId: vehicle.customerId, type: checked?.details.kind ?? input.type, source, storageKey: key, mimeType: mime, sizeBytes: file.size,
      title: input.title?.trim() || path.parse(file.originalname).name.slice(0, 120), uploadedById: actor.id,
      ...(checked?.text ? { ocrText: checked.text } : {}),
      ...(checked ? { details: checked.details as unknown as Prisma.InputJsonValue } : {}),
    });
    if (checked) await this.learnFrom(actor, vehicleId, checked.details.updates);
    return this.present(created);
  }

  async remove(actor: AuthUser, vehicleId: string, documentId: string) {
    await this.vehicles.get(actor, vehicleId);
    const doc = await this.documents.find(documentId);
    if (!doc || doc.vehicleId !== vehicleId) throw new NotFoundError('Document');
    if (actor.role === 'TECHNICIAN') throw new ForbiddenError('Technicians cannot delete customer documents');
    await this.documents.delete(documentId);
    await this.storage.remove(doc.storageKey).catch(() => undefined); // the record is already gone; a stray file is harmless
  }

  async summary(actor: AuthUser, vehicleId: string) {
    await this.vehicles.get(actor, vehicleId);
    const rows = await this.documents.countByType(vehicleId);
    return Object.fromEntries(rows.map((r) => [r.type, r._count._all]));
  }

  /**
   * Reads a customer's document and checks it before anything is stored: it must be for this car (number plate or VIN,
   * and the make and model when the paper names them), really be an invoice, service report or warranty paper, and not
   * be a paper already saved on this car. A paper saved under the wrong one of those three kinds is moved to the right
   * one. Returns the text (kept so the chat can use it) and what was found and checked.
   */
  private async readAndCheck(
    vehicle: { id: string; registrationNo: string; vin?: string | null; make: string; model: string; odometerKm: number; warrantyExpires: Date | null },
    file: UploadedFile, mime: string, type: VehicleDocumentType,
  ) {
    if (!CUSTOMER_DOCUMENT_TYPES.includes(type)) throw new BadRequestError('You can add a previous repair report, an invoice or a warranty paper');
    if (!READABLE_MIME.has(mime)) throw new BadRequestError('Upload a PDF or a photo (JPG, PNG, WebP)');
    let text: string;
    const started = Date.now();
    try {
      if (!this.ai) throw new Error('No document reader configured');
      text = ((await this.ai.ocr(file.buffer, file.originalname, mime)).text ?? '').trim().slice(0, MAX_TEXT);
    } catch (error) {
      console.warn('Could not read a vehicle document:', (error as Error).message);
      throw new UpstreamError('We could not read this document right now. Please try again in a moment.', { reason: 'NOT_READ' });
    }
    const reading = await this.readPaper(text);
    const verdict = judgeDocument({ chosen: type, kinds: reading?.kinds ?? null, fields: reading?.fields ?? {}, match: matchVehicle(text, vehicle), car: vehicle });
    // The text itself stays out of the trace; only what was found is recorded.
    await recordSingleStep(this.runs, 'DOCUMENT', {
      agent: 'Document checker', step: 'check_document', durationMs: Date.now() - started,
      summary: verdict.refusal ? `Refused: ${verdict.refusal}.` : `Read as ${verdict.kind}${verdict.corrected ? ' (corrected from the chosen type)' : ''}.`,
      input: { vehicleId: vehicle.id, chosen: type, mime, characters: text.length },
      output: { kinds: reading?.kinds ?? null, fields: reading?.fields ?? {}, kind: verdict.kind, refusal: verdict.refusal ?? null, checks: verdict.checks },
    });
    if (verdict.refusal) throw refusalError(verdict.refusal, type);
    const same = text ? await this.documents.findSameText(vehicle.id, text) : null;
    if (same) throw new ConflictError(`This document is already saved on this car as "${same.title}".`, { reason: 'DUPLICATE', title: same.title });
    const details = { kind: verdict.kind, chosen: type, corrected: verdict.corrected, fields: reading?.fields ?? {}, checks: verdict.checks, updates: verdict.updates };
    return { text, details };
  }

  /** What kind of paper it is and what it says. A paper is never refused because this check is unavailable. */
  private async readPaper(text: string): Promise<{ kinds: string[]; fields: PaperFields } | null> {
    if (!this.ai?.checkDocument || !text) return null;
    try {
      const reading = await this.ai.checkDocument(text);
      return { kinds: Array.isArray(reading.kinds) ? reading.kinds : [], fields: reading.fields ?? {} };
    } catch (error) {
      console.warn('Could not check what kind of document this is:', (error as Error).message);
      return null;
    }
  }

  /** Brings the car's record up to date from the paper: a higher km reading, and the warranty date when none is set. */
  private async learnFrom(actor: AuthUser, vehicleId: string, updates: Verdict['updates']) {
    const change = {
      ...(updates.odometerKm ? { odometerKm: updates.odometerKm } : {}),
      ...(updates.warrantyExpires ? { warrantyExpires: new Date(updates.warrantyExpires) } : {}),
    };
    if (!Object.keys(change).length) return;
    // The paper is already saved; a failed update must not turn a good upload into an error.
    await this.vehicles.update(actor, vehicleId, change).catch((error: Error) => console.warn('Could not update the car from a document:', error.message));
  }

  /** Adds a fresh download link to a document record and hides the internal storage key. */
  private async present(doc: { storageKey: string } & Record<string, unknown>) {
    const { storageKey, ...rest } = doc;
    try {
      return { ...rest, url: await this.storage.url(storageKey) };
    } catch (error) {
      // One missing or unreadable file must never break the whole list (or the technician's job screen).
      console.warn(`Could not create a link for document ${String(rest.id)}: ${(error as Error).message}`);
      return { ...rest, url: `/uploads/${storageKey}`, unavailable: true };
    }
  }
}

/** The customer-facing reason a paper was turned away. The frontend shows a translated version keyed by `reason`. */
function refusalError(refusal: Refusal, chosen: VehicleDocumentType) {
  switch (refusal.reason) {
    case 'WRONG_CAR':
      return new BadRequestError(`This document is for a different car (${refusal.found}). Please upload a document for ${refusal.plate}.`, refusal);
    case 'NO_CAR_ID':
      return new BadRequestError("We could not find this car's number plate or VIN on the document. Please upload a clearer copy that shows it.", refusal);
    case 'WRONG_MODEL':
      return new BadRequestError(`This document is for a ${refusal.found}, but this car is a ${refusal.car}.`, refusal);
    case 'WRONG_KIND':
      return new BadRequestError(`This looks like ${PAPER_NAME[refusal.found ?? ''] ?? 'another kind of paper'}, not ${PAPER_NAME[chosen]}. You can add a previous repair report, an invoice or a warranty paper.`, refusal);
    case 'NOT_A_RECORD':
      return new BadRequestError('This does not look like an invoice, a service report or a warranty paper.', refusal);
  }
}
