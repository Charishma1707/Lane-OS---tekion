import { traceData } from '../utils/traceClean';
import { Prisma } from '@prisma/client';
import { toAppLanguage } from '../config/languages';
import { BadRequestError, ConflictError, NotFoundError, UpstreamError } from '../errors/AppError';
import type { AiClient } from '../interfaces/aiClient';
import type { ComplaintRepository, DiagnosisData, TurnMessage, TurnWrite } from '../repositories/complaint.repository';
import type { WorkflowRepository } from '../repositories/workflow.repository';
import type { DiagnosisResult, IntakeMessage, IntakeRequest, IntakeResult, LogStep } from '../types/ai';
import type { AuthUser } from '../types/auth';
import { assertCanAccessCustomer } from './access';
import { presentComplaint } from './fileLinks';
import type { StoredFile, UploadedFile, UploadService } from './upload.service';

export interface ComplaintFiles {
  images: UploadedFile[];
  audio?: UploadedFile;
}

type VehicleWithOwner = NonNullable<Awaited<ReturnType<ComplaintRepository['vehicleWithOwner']>>>;
type Complaint = NonNullable<Awaited<ReturnType<ComplaintRepository['findComplaint']>>>;

const REPLY_KIND = { ASK: 'QUESTION', ASK_PHOTO: 'PHOTO_REQUEST', FINISH: 'SUMMARY' } as const;
/** Replies that are not about a problem with the car: nothing is diagnosed and the chat stays open. */
const NO_PROBLEM = new Set<string>(['NOT_CAR', 'QUESTION']);
const day = (date: Date) => date.toISOString().slice(0, 10);
const RECEIVED = 'This message was already received.';
const NO_REPLY = 'We could not reply just now. Your message was not sent, please try again.';

/**
 * The "report a problem" chat. Each customer message (text, voice or photos) is one turn: the assistant reads the whole
 * conversation, and the message, the reply and the latest diagnosis are saved together.
 */
export class ComplaintService {
  constructor(
    private readonly complaints: ComplaintRepository,
    private readonly workflow: WorkflowRepository,
    private readonly ai: AiClient,
    private readonly uploads: UploadService,
  ) {}

  async submit(actor: AuthUser, input: { vehicleId: string; text?: string; language?: string; chatId?: string }, files: ComplaintFiles) {
    const vehicle = await this.requireVehicle(actor, input.vehicleId);
    // The page was refreshed or the reply got lost, and the first message arrived again.
    if (input.chatId && await this.complaints.findComplaint(input.chatId)) throw new ConflictError(RECEIVED);
    const { id, voice } = await this.turn(vehicle, null, input.text, files, input.language, input.chatId);
    return { complaint: await this.presented(id), voice };
  }

  /** A further message in the same chat. Refused once the visit is booked. */
  async answer(actor: AuthUser, complaintId: string, answer: string | undefined, files: ComplaintFiles) {
    const existing = await this.requireComplaint(actor, complaintId);
    if (existing.diagnosis?.appointment) throw new ConflictError('This visit is already booked, so the chat is closed.');
    const vehicle = await this.requireVehicle(actor, existing.vehicleId);
    await this.turn(vehicle, existing, answer, files);
    const complaint = await this.presented(complaintId);
    return { complaint, imageCount: complaint.images.length };
  }

  async get(actor: AuthUser, id: string) {
    return this.withService(await this.requireComplaint(actor, id));
  }

  /**
   * The customer's chats for the side list, most recently active first. Each chat keeps its own messages, photos and
   * diagnosis in the database; the list only says which ones exist, so switching chats always loads that chat alone.
   */
  async list(actor: AuthUser) {
    if (!actor.customerId) throw new BadRequestError('Only customers have complaints');
    const rows = await this.complaints.chatSummaries(actor.customerId);
    return rows
      .map((c) => ({
        id: c.id,
        title: c.text.length > 80 ? `${c.text.slice(0, 80).trimEnd()}…` : c.text,
        state: c.state,
        createdAt: c.createdAt.toISOString(),
        lastActivityAt: (c.messages[0]?.createdAt ?? c.createdAt).toISOString(),
        vehicle: c.vehicle,
        appointment: c.diagnosis?.appointment ?? null,
      }))
      .sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
  }

  // ---- one turn ------------------------------------------------------------------------------------------

  private async turn(vehicle: VehicleWithOwner, existing: Complaint | null, typed: string | undefined, files: ComplaintFiles, language?: string, newId?: string) {
    const steps: LogStep[] = [{
      agent: 'Chat Assistant', step: 'received', summary: existing ? 'Received a follow-up message from the customer.' : 'Received a new complaint from the customer.', durationMs: 0,
      input: traceData({
        message: typed ?? '', photos: files.images.length, voiceNote: Boolean(files.audio), chat: existing ? 'follow-up' : 'new', language: language ?? 'en',
        vehicle: { make: vehicle.make, model: vehicle.model, year: vehicle.year, odometerKm: vehicle.odometerKm },
      }),
    }];
    const voice = files.audio ? await this.transcribe(files.audio, steps) : null;
    const said = [typed?.trim(), voice?.text].filter(Boolean).join(' ').trim();
    if (!said && !files.images.length) {
      throw files.audio
        ? new UpstreamError('Voice transcription is unavailable right now. Please type your complaint instead.', voice)
        : new BadRequestError('Describe the problem by text or voice');
    }

    const images = await Promise.all(files.images.map((image) => this.uploads.saveImage(image, 'complaints')));
    const audio = files.audio ? await this.uploads.saveAudio(files.audio) : null;
    const result = await this.ask(vehicle, existing, said, images, steps);

    // Small talk and general questions (opening hours, prices) are answered, never diagnosed: the chat stays open.
    const offTopic = NO_PROBLEM.has(result.category);
    const write: TurnWrite = {
      ...(existing ? { complaintId: existing.id, expectedAnswerCount: existing.answerCount } : {
        newId, language: voice?.language ? toAppLanguage(voice.language) : (language ?? 'en'),
        audioUrl: audio?.url, audioStorageKey: audio?.key, transcript: voice?.text || undefined,
      }),
      customerId: vehicle.customerId,
      vehicleId: vehicle.id,
      text: [existing?.text, said].filter(Boolean).join(' '),
      context: (result.diagnosis?.context ?? existing?.context ?? {}) as Prisma.InputJsonValue,
      // Small talk in the middle of a chat must not undo what is already known about the car.
      state: offTopic ? (existing?.state ?? 'ASKING') : result.action === 'FINISH' ? 'READY' : 'ASKING',
      category: offTopic && existing?.diagnosis ? (existing.category ?? result.category) : result.category,
      messages: this.messages(existing, said, images, audio, result),
      diagnosis: result.diagnosis ? this.diagnosisData(result.diagnosis) : null,
    };
    const id = await this.save(write);

    steps.push({
      agent: 'Chat Assistant', step: 'saved', summary: `Saved the chat as ${write.state}.`, durationMs: 0,
      output: traceData({ complaintId: id, state: write.state, category: write.category, reply: result.reply, action: result.action, safetyWarning: result.safetyWarning, answeredBy: result.source, diagnosis: write.diagnosis?.data ?? null }),
    });
    await this.recordRun(id, steps);
    return { id, voice: voice ? { engine: voice.engine, language: voice.language } : null };
  }

  private async ask(vehicle: VehicleWithOwner, existing: Complaint | null, said: string, images: StoredFile[], steps: LogStep[]): Promise<IntakeResult> {
    const [corpus, recent, past, services, papers] = await Promise.all([
      this.complaints.repairCorpus(vehicle.id), this.complaints.recentRepairs(vehicle.id),
      this.complaints.pastComplaints(vehicle.id, existing?.id), this.complaints.intakeServices(), this.complaints.carDocuments(vehicle.id),
    ]);
    const earlier: IntakeMessage[] = !existing ? []
      : existing.messages?.length
        ? existing.messages.map((m) => ({ sender: m.sender, kind: m.kind, text: m.text }))
        : [{ sender: 'CUSTOMER', kind: 'TEXT', text: existing.text }];

    const request: IntakeRequest = {
      language: vehicle.customer.user.language,
      vehicle: { make: vehicle.make, model: vehicle.model, year: vehicle.year, odometerKm: vehicle.odometerKm },
      messages: [...earlier, { sender: 'CUSTOMER', kind: 'TEXT', text: said }],
      newImages: images.map((i) => ({ mimeType: i.mimeType, dataBase64: i.buffer.toString('base64') })),
      photoNotes: [...new Set((existing?.images ?? []).map((i) => i.visionSummary).filter((s): s is string => Boolean(s)))],
      facts: (existing?.context ?? {}) as Record<string, unknown>,
      history: recent.map((r) => ({ fault: r.fault, summary: r.summary, performedAt: day(r.performedAt) })),
      pastComplaints: past.map((c) => ({ text: c.text, when: day(c.createdAt) })),
      services: services.map((s) => ({
        fault: s.fault, serviceType: s.name, skill: s.skill, bayKind: s.bayKind, severity: s.severity, durationMin: s.durationMin,
        laborInr: s.laborInr, partCode: s.partCode, safetyCritical: s.safetyCritical, description: s.description,
      })),
      historicalRepairs: corpus.map((c) => ({ fault: c.fault, summary: c.summary })),
      documents: papers.map((d) => ({ type: d.type, title: d.title, when: day(d.createdAt), text: (d.ocrText ?? '').slice(0, 1500) })),
    };
    steps.push({
      agent: 'Chat Assistant', step: 'gathered', summary: 'Collected the car history and the service list from the database.', durationMs: 0,
      output: traceData({
        pastRepairs: request.history.length, similarRepairs: request.historicalRepairs.length, pastComplaints: request.pastComplaints.length,
        carDocuments: request.documents.length,
        services: request.services.length, conversation: request.messages, factsSoFar: request.facts, photoNotes: request.photoNotes,
      }),
    });
    const result = await this.intake(request);
    steps.push(...result.steps, {
      agent: 'Intake', step: 'result', durationMs: 0,
      summary: result.source === 'rules' ? 'Replied using the backup rules.' : `Replied using ${result.source}.`,
    });
    return result;
  }

  /** What the customer reads when the assistant fails: no technical words. The cause goes to the server log. */
  private async intake(request: IntakeRequest) {
    try {
      return await this.ai.intakeTurn(request);
    } catch (error) {
      if (!(error instanceof UpstreamError)) throw error;
      console.error('The assistant did not answer:', error.message, error.details);
      throw new UpstreamError(NO_REPLY);
    }
  }

  private async save(write: TurnWrite) {
    try {
      return await this.complaints.saveTurn(write);
    } catch (error) {
      // Two copies of the same first message arrived together; the other one was saved.
      if (write.newId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictError(RECEIVED);
      throw error;
    }
  }

  /** The rows this turn adds: what the customer sent, a danger warning (once per chat) and the reply. */
  private messages(existing: Complaint | null, said: string, images: StoredFile[], audio: StoredFile | null, result: IntakeResult): TurnMessage[] {
    const rows: TurnMessage[] = [];
    // A complaint saved before the chat has only its text: keep it as the first message.
    if (existing && !existing.messages?.length) {
      rows.push({ sender: 'CUSTOMER', kind: 'TEXT', text: existing.text, createdAt: existing.createdAt, adoptImageIds: (existing.images ?? []).map((i) => i.id) });
    }
    rows.push({
      sender: 'CUSTOMER', kind: 'TEXT', text: said, audioStorageKey: audio?.key,
      images: images.map((i) => ({ url: i.url, storageKey: i.key, visionSummary: result.photoSummary })),
    });
    if (result.safetyWarning && !existing?.messages?.some((m) => m.kind === 'SAFETY')) {
      rows.push({ sender: 'ASSISTANT', kind: 'SAFETY', text: result.safetyWarning });
    }
    if (result.reply) {
      rows.push({ sender: 'ASSISTANT', kind: NO_PROBLEM.has(result.category) ? 'TEXT' : REPLY_KIND[result.action], text: result.reply });
    }
    return rows;
  }

  private diagnosisData(d: DiagnosisResult) {
    const data: DiagnosisData = {
      fault: d.fault, severity: d.severity, confidence: d.confidence, confidenceBreakdown: d.confidenceBreakdown,
      estimatedMinutes: d.estimatedMinutes, estimatedCostInr: d.estimatedCostInr, followUpQuestion: d.followUpQuestion,
      requiresApproval: d.requiresApproval, explanation: d.explanation, safetyWarning: d.safetyWarning, alternatives: d.alternatives,
    };
    return { data, parts: d.parts.map((p) => ({ partId: p.partId, quantity: p.quantity, fitScore: p.fitScore })) };
  }

  // ---- helpers -------------------------------------------------------------------------------------------

  private async presented(id: string) {
    const complaint = await this.complaints.findComplaint(id);
    if (!complaint) throw new NotFoundError('Complaint');
    return this.withService(complaint);
  }

  /** The complaint as the customer sees it, naming the service its diagnosis recommends. */
  private async withService(complaint: Complaint) {
    const presented = await presentComplaint(this.uploads.storage, complaint);
    if (!presented.diagnosis) return presented;
    const service = await this.complaints.serviceByFault(presented.diagnosis.fault);
    return { ...presented, diagnosis: { ...presented.diagnosis, recommendedService: service?.name ?? null } };
  }

  private async requireVehicle(actor: AuthUser, vehicleId: string): Promise<VehicleWithOwner> {
    const vehicle = await this.complaints.vehicleWithOwner(vehicleId);
    if (!vehicle) throw new NotFoundError('Vehicle');
    assertCanAccessCustomer(actor, vehicle.customerId);
    return vehicle;
  }

  private async requireComplaint(actor: AuthUser, id: string) {
    const complaint = await this.complaints.findComplaint(id);
    if (!complaint) throw new NotFoundError('Complaint');
    assertCanAccessCustomer(actor, complaint.customerId);
    return complaint;
  }

  private async transcribe(audio: UploadedFile, steps: LogStep[]) {
    const started = Date.now();
    try {
      const result = await this.ai.transcribe(audio.buffer, audio.originalname, audio.mimetype.split(';')[0]);
      steps.push({
        agent: 'Perception', step: 'speech_to_text', summary: `Transcribed voice (${result.language}) with ${result.engine}.`, durationMs: Date.now() - started,
        input: { fileType: audio.mimetype, bytes: audio.size }, output: traceData(result),
      });
      return result;
    } catch (error) {
      steps.push({ agent: 'Perception', step: 'speech_to_text', summary: `Voice transcription failed: ${(error as Error).message}`, durationMs: Date.now() - started });
      return { text: '', language: 'unknown', engine: 'unavailable', error: (error as Error).message };
    }
  }

  /** The turn is already saved, so a failure to record it for the admin view must not fail the customer's message. */
  private async recordRun(complaintId: string, steps: LogStep[]) {
    try {
      await this.workflow.createRun({
        trigger: 'COMPLAINT', status: 'COMPLETED', complaintId, steps, totalMs: steps.reduce((sum, s) => sum + s.durationMs, 0),
      });
    } catch (error) {
      console.error('Could not record a chat turn:', (error as Error).message);
    }
  }
}
