import type { PaperFields } from '../utils/documentCheck';
import type { AssistantReply } from '../types/assistant';
import type {
  CustomerInput, IntakeRequest, IntakeResult, TwinJob, TwinSnapshot, WorkflowResponse,
} from '../types/ai';

/**
 * Everything the backend needs from the Python AI service.
 * Services depend on this interface, so the transport can change freely.
 */
export interface VehicleDocumentReading {
  documentType: 'REGISTRATION' | 'INVOICE' | 'OTHER';
  engine?: string; // what read the text, for the developer view only
  fields: Partial<{
    registrationNo: string; make: string; model: string; year: number; fuelType: string; odometerKm: number;
    lastServiceDate: string; lastServiceName: string;
  }>;
}

export interface MaintenanceReviewRequest {
  customerName: string;
  car: string;
  items: { key: string; service: string; fault: string; reason: string; priceInr: number }[];
  documents: { type: string; title: string; when: string; text: string }[];
}

export interface MaintenanceReviewResult {
  doneElsewhere: { key: string; evidence: string; document: string; when: string }[];
  message: { title: string; body: string } | null; // English; null when nothing is left to remind about
  mode: 'llm' | 'template';
}

export interface AiClient {
  /** One customer message in a "report a problem" chat. */
  intakeTurn(request: IntakeRequest): Promise<IntakeResult>;
  transcribe(audio: Buffer, filename: string, mimeType: string): Promise<{ text: string; language: string; engine: string }>;
  ocr(image: Buffer, filename: string, mimeType: string): Promise<{ text: string; engine: string }>;
  /** Vehicle details written on a registration certificate or invoice. */
  readVehicleDocument(file: Buffer, filename: string, mimeType: string): Promise<VehicleDocumentReading>;
  runBooking(input: { job: TwinJob; preferredStartMin?: number; snapshot: TwinSnapshot; customer: CustomerInput }): Promise<WorkflowResponse>;
  /** `history`: earlier turns, oldest first, so a follow-up keeps its subject. `topic`: the previous reply's topic. */
  assistantAsk(message: string, language: string, inputEnglish?: boolean, history?: { role: 'customer' | 'assistant'; text: string }[], topic?: string): Promise<AssistantReply>;
  speak(text: string, language: string): Promise<{ audioBase64: string; mimeType: string; engine: string }>;
  /** Translate short text. Rejects when the translation service is unavailable, so callers can fall back to the original. */
  translate(text: string, target: string, source?: string): Promise<string>;
  /** Search the knowledge base (service manuals and procedures). Returns an empty list when search is unavailable. */
  searchKnowledge(query: string, filters?: Record<string, string>, k?: number): Promise<{ title: string; heading: string; snippet: string; source: string }[]>;
  /** Which part an English complaint mentions. A hint for the service team: it never says whether something is wrong. */
  classifyComplaint(text: string): Promise<{ available: boolean; component: string | null; score: number | null; sure: boolean }>;
  /** What kind of paper a document's text is (best first) and the details it states, such as date, amount and km reading. */
  checkDocument(text: string): Promise<{ kinds: string[]; fields: PaperFields }>;
  /** One car's due services: work already done elsewhere (quoted from its papers) and the reminder text. */
  reviewMaintenance(request: MaintenanceReviewRequest): Promise<MaintenanceReviewResult>;
  status(): Promise<Record<string, unknown>>;
}
