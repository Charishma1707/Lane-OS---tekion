/** Wire types for the Python AI service (mirror of ai-agents/models/*.py). Times are minutes since IST midnight. */

export interface TwinTechnician { id: string; name: string; skills: string[]; available: boolean; shiftStartMin: number; shiftEndMin: number
  /** Soft preferences only: languages spoken and the average customer rating (null until someone rates). */
  languages?: string[]; rating?: number | null }
export interface TwinBay { id: string; code: string; kind: string; available: boolean }
export interface TwinJob {
  appointmentId: string; label: string; customerName: string; vehicleLabel: string; skill: string; bayKind: string;
  durationMin: number; status: string; techId: string | null; bayId: string | null; startMin: number | null; endMin: number | null;
  partIds: string[]; partsReadyMin: number | null; promisedEndMin: number | null;
  /** From the diagnosis: LOW | MEDIUM | HIGH, and its calibrated confidence. The AI gate uses both. */
  severity?: string; diagnosisConfidence?: number | null;
  language?: string; // the language the customer prefers
}
export interface TwinPart { partId: string; sku: string; name: string; unitPriceInr: number; safetyCritical: boolean; ownStock: number }
export interface TwinStock { kind: string; name: string; city: string; partId: string; quantity: number; transferLeadMin: number }
export interface TwinSupplier { id: string; name: string; kind: string; city: string; leadTimeHrs: number; reliability: number }
export interface TwinSnapshot {
  nowMin: number; technicians: TwinTechnician[]; bays: TwinBay[]; jobs: TwinJob[];
  parts: TwinPart[]; stockLocations: TwinStock[]; suppliers: TwinSupplier[];
}

export type MessageSender = 'CUSTOMER' | 'ASSISTANT';
export type MessageKind = 'TEXT' | 'QUESTION' | 'PHOTO_REQUEST' | 'SAFETY' | 'SUMMARY';
export interface IntakeMessage { sender: MessageSender; kind: MessageKind; text: string }
/** A bookable service from the database. */
export interface ServiceOption {
  fault: string; serviceType: string; skill: string; bayKind: string; severity: string; durationMin: number; laborInr: number;
  partCode: string | null; safetyCritical: boolean; description: string;
}
export interface IntakeRequest {
  language: string;
  vehicle: { make: string; model: string; year?: number; odometerKm?: number };
  messages: IntakeMessage[]; // oldest first; the last one is the new customer message
  newImages: { mimeType: string; dataBase64: string }[];
  photoNotes: string[];
  facts: Record<string, unknown>;
  history: { fault: string; summary: string; performedAt: string }[]; // this car's recent repairs
  pastComplaints: { text: string; when: string }[];
  services: ServiceOption[];
  historicalRepairs: { fault: string; summary: string }[];
  documents: { type: string; title: string; when: string; text: string }[]; // the customer's own papers for this car, as read
}
export interface IntakeResult {
  category: 'FAULT' | 'ACCIDENT' | 'ROUTINE' | 'NOT_CAR' | 'QUESTION';
  action: 'ASK' | 'ASK_PHOTO' | 'FINISH';
  reply: string | null; safetyWarning: string | null; photoSummary: string | null; needsInspection: boolean;
  diagnosis: DiagnosisResult | null; source: string; steps: LogStep[];
}

export interface DiagnosisResult {
  fault: string; serviceType: string; skill: string; bayKind: string; severity: string; confidence: number;
  confidenceBreakdown: Record<string, number>; estimatedMinutes: number; estimatedCostInr: number;
  followUpQuestion: string | null; requiresApproval: boolean; explanation: string;
  parts: { partId: string; sku: string; name: string; quantity: number; fitScore: number; priceInr: number; safetyCritical: boolean }[];
  alternatives: { fault: string; probability: number }[]; visionSummary: string | null; source: string;
  context: Record<string, unknown>; safetyWarning: string | null;
}

export interface Placement { appointmentId: string; techId: string; bayId: string; startMin: number; endMin: number }
export interface JobChange { appointmentId: string; before: Placement | null; after: Placement; explanation: string }
export interface PartOption {
  sourceKind: string; sourceName: string; quantity: number; unitPriceInr: number; readyMin: number;
  reliability: number; score: number; needsApproval: boolean; note: string;
}
export interface CustomerMessage { title: string; body: string; emailSubject: string; emailBody: string; language: string }
export interface WorkflowDecision {
  summary: string; primary: JobChange | null; changes: JobChange[]; chosenPart: PartOption | null; partOptions: PartOption[];
  solver: { status: string; objective: number | null; wallMs: number; jobsPlanned: number } | null;
  explanation: string[]; confidence: number; requiresApproval: boolean; approvalReasons: string[];
  etaDeltaMin: number | null; customerMessage: CustomerMessage | null; analytics: Record<string, unknown>;
}
export interface LogStep {
  agent: string; step: string; summary: string; durationMs: number; input?: Record<string, unknown> | null; output?: Record<string, unknown> | null;
}
export interface WorkflowResponse {
  trigger: string; status: 'COMPLETED' | 'AWAITING_APPROVAL' | 'FAILED'; decision: WorkflowDecision | null;
  steps: LogStep[]; totalMs: number; error: string | null;
}

export interface CustomerInput { name: string; language: string }
