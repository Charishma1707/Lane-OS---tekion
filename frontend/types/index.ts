/** Shapes returned by the LaneOS backend (see backend/src/routes). Dates arrive as ISO strings. */

export type Role = 'CUSTOMER' | 'TECHNICIAN' | 'ADMIN' | 'DEVELOPER';
export type AppointmentStatus = 'PENDING' | 'CONFIRMED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'DELAYED';
export type RepairStage = 'VEHICLE_RECEIVED' | 'INSPECTION_STARTED' | 'DIAGNOSIS_COMPLETE' | 'WAITING_FOR_PARTS' | 'WAITING_FOR_APPROVAL' | 'REPAIR_IN_PROGRESS' | 'QUALITY_CHECK' | 'VEHICLE_READY' | 'DELIVERED';

export interface User {
  id: string; name: string; email: string; phone: string | null; role: Role; language: string;
  dealershipId: string | null; customerId: string | null; technicianId?: string | null;
  status?: 'ACTIVE' | 'INVITED' | 'DISABLED'; emailVerified?: boolean;
}

export interface Vehicle {
  id: string; registrationNo: string; vin: string; make: string; model: string; year: number; odometerKm: number;
  variant?: string | null; fuelType?: string | null; transmission?: string | null;
  insuranceProvider?: string | null; insurancePolicyNo?: string | null; insuranceExpires?: string | null;
  warrantyExpires: string | null; customer?: { user: { name: string } };
}

export type VehicleDocumentType = 'SERVICE_REPORT' | 'INVOICE' | 'WARRANTY' | 'INSURANCE' | 'REGISTRATION' | 'INSPECTION_REPORT' | 'IMAGE' | 'OTHER';
export const DOCUMENT_TYPES: VehicleDocumentType[] = ['SERVICE_REPORT', 'INVOICE', 'WARRANTY', 'INSURANCE', 'REGISTRATION', 'INSPECTION_REPORT', 'IMAGE', 'OTHER'];
/** What a customer may add to a car: papers from earlier visits, each checked against the car's number plate or VIN. */
export const CUSTOMER_DOCUMENT_TYPES: VehicleDocumentType[] = ['SERVICE_REPORT', 'INVOICE', 'WARRANTY'];
export interface VehicleDocument {
  id: string; vehicleId: string; type: VehicleDocumentType; title: string; url: string; mimeType: string; sizeBytes: number;
  source: 'UPLOAD' | 'ASSISTANT' | 'TECHNICIAN'; createdAt: string;
  /** What was read from a customer's paper and checked against the car. Absent on older and staff-added documents. */
  details?: DocumentDetails | null;
}

export interface DocumentDetails {
  kind: VehicleDocumentType; chosen: VehicleDocumentType; corrected: boolean;
  fields: { date?: string; warrantyUntil?: string; odometerKm?: number; amountInr?: number; garage?: string; work?: string; registrationNo?: string; vin?: string; make?: string; model?: string };
  checks: { check: 'PLATE' | 'VIN' | 'MAKE_MODEL' | 'KIND'; value: string }[];
  updates: { odometerKm?: number; warrantyExpires?: string };
}

export interface Paged<T> { data: T[]; meta: { page: number; pageSize: number; total: number; totalPages: number; unread?: number } }

export interface Diagnosis {
  id: string; fault: string; severity: 'LOW' | 'MEDIUM' | 'HIGH'; confidence: number;
  confidenceBreakdown: { classProbability: number; retrievalAgreement: number; partFit: number; raw: number; calibrated: number };
  estimatedMinutes: number; estimatedCostInr: number; followUpQuestion: string | null; safetyWarning?: string | null; requiresApproval: boolean; explanation: string;
  parts: { id: string; quantity: number; fitScore: number; part: { id: string; name: string; sku: string; unitPriceInr: number; safetyCritical: boolean } }[];
  appointment?: { id: string; status: AppointmentStatus } | null;
  recommendedService?: string | null;
}

/** A photo as the browser receives it. `unavailable` means the file could not be linked. */
export interface ChatImage { id: string; url: string; visionSummary?: string | null; unavailable?: boolean }
export interface ChatMessage {
  id: string; sender: 'CUSTOMER' | 'ASSISTANT'; kind: 'TEXT' | 'QUESTION' | 'PHOTO_REQUEST' | 'SAFETY' | 'SUMMARY';
  text: string; createdAt: string; images: ChatImage[]; audioUrl?: string | null;
}

export interface Complaint {
  id: string; text: string; language: string; createdAt: string; audioUrl: string | null; transcript: string | null;
  state: 'ASKING' | 'READY'; category: string | null; messages: ChatMessage[];
  images: ChatImage[];
  vehicle: { id: string; make: string; model: string; registrationNo: string };
  diagnosis: Diagnosis | null;
}

/** One line in the customer's list of problem chats. The chat itself is loaded only when it is opened. */
export interface ChatSummary {
  id: string; title: string; state: Complaint['state']; createdAt: string; lastActivityAt: string;
  vehicle: { id: string; make: string; model: string; registrationNo: string };
  appointment: { id: string; status: AppointmentStatus } | null;
}

/** Where a booking stands with the technician's check. Null for visits made before it existed. */
export type WorkState = 'AWAITING_REVIEW' | 'AWAITING_CUSTOMER' | 'WAITING_FOR_PARTS' | 'SCHEDULED';
/** Why we gave a visit a new time; the customer's page words it from these facts. */
export interface ChangeReason {
  kind: 'PART_LATE' | 'PART_DELAYED' | 'PART_ARRIVED_LATE' | 'CUSTOMER_REBOOK' | 'BAY_MAINTENANCE' | 'TECHNICIAN_LEAVE' | 'SERVICE_ADDED';
  part?: string; from?: string; arrivesAt?: string; days?: number; asked?: string;
}
export interface VisitChangeDetail { fromStart: string; toStart: string; fromCostInr: number; toCostInr: number; reason?: ChangeReason }
export interface ReviewDetail { note?: string; change?: VisitChangeDetail }
/** What leave, maintenance or a late part did to the booked visits. */
export interface Replanned { appointmentId: string; result: 'ASKED' | 'MOVED' | 'NO_TIME' | 'UNCHANGED' }

export interface Appointment {
  workState?: WorkState | null; reviewDetail?: ReviewDetail | null;
  id: string; serviceType: string; status: AppointmentStatus; source: 'ONLINE' | 'WALK_IN';
  slotStart: string; slotEnd: string; eta: string | null; etaExplanation: { event?: string } | null; planReasons?: PlanReasons; partsReadyAt: string | null;
  customer: { id: string; user: { name: string; phone?: string | null } };
  vehicle: { id: string; make: string; model: string; registrationNo: string };
  technician: { id: string; name: string } | null;
  bay: { id: string; code: string } | null;
}

/** Why a technician and time were chosen. Only true reasons are set; the interface puts them into words. */
export interface PlanReasons {
  technician: { name: string; trained: boolean; experienceYears: number; languages: string[] } | null;
  scheduled: boolean; changed: boolean; waitsForPart: boolean; weighed?: boolean; speaksPreferred?: boolean;
}

export interface PartOption {
  sourceKind: string; sourceName: string; quantity: number; unitPriceInr: number; readyMin: number;
  reliability: number; score: number; needsApproval: boolean; note: string;
}

export interface RepairEvent { id: string; stage: RepairStage; note: string; createdAt: string }
export interface RepairMedia { id: string; url: string; kind: string; caption: string | null; createdAt: string }

export interface AppointmentDetail extends Appointment {
  diagnosis: Diagnosis & { complaint: Complaint } | null;
  repair: { id: string; stage: RepairStage; events: RepairEvent[]; images: RepairMedia[] } | null;
  disruptions: { id: string; type: string; status: string; createdAt: string }[];
  invoice: { id: string; lines: { description: string; amountInr: number }[]; totalInr: number } | null;
  rating?: { stars: number; comment: string | null } | null;
  followUp?: { status: 'ASKED' | 'FINE' | 'PROBLEM' | 'BOOKED' | 'CLOSED'; sentAt: string; answeredAt: string | null } | null;
}

export interface Timeline { appointmentId: string; status: AppointmentStatus; stage: RepairStage | null; events: RepairEvent[]; media: RepairMedia[] }

export interface AppNotification { id: string; title: string; body: string; channel: string; readAt: string | null; createdAt: string }
export interface EmailLog { id: string; toAddress: string; subject: string; body: string; status: 'SENT' | 'FAILED' | 'SKIPPED'; error: string | null; createdAt: string }

export interface DashboardSummary {
  appointmentsToday: { total: number; confirmed: number; inProgress: number; pending: number; delayed: number; completed: number };
  walkInsToday: number;
  bays: { total: number; occupied: number; occupancyPercent: number };
  technicians: { total: number; onShift: number; averageUtilizationPercent: number };
  parts: { availabilityPercent: number; lowStockItems: number };
  approvalsPending: { total: number; byKind: Record<string, number> };
}

export interface Technician {
  id: string; name: string; skills: string[]; status: 'ON_SHIFT' | 'ON_LEAVE'; utilization: number;
  leaveFrom?: string | null; leaveUntil?: string | null;
  user?: { id: string; email: string; status: 'ACTIVE' | 'INVITED' | 'DISABLED'; phone: string | null } | null;
  appointments: { id: string; status: string; serviceType: string; slotStart: string; slotEnd: string }[];
}

export interface Bay {
  id: string; code: string; kind: string; status: 'FREE' | 'OCCUPIED' | 'MAINTENANCE';
  maintenanceFrom?: string | null; maintenanceUntil?: string | null;
  appointments: {
    id: string; status: string; serviceType: string; slotStart: string; slotEnd: string; vehicle: { make: string; model: string };
    technician?: { id: string; name: string } | null;
  }[];
}

export interface InventoryRow {
  id: string; quantity: number; reorderLevel: number;
  part: { id: string; name: string; sku: string; category: string; unitPriceInr: number; safetyCritical: boolean };
  dealership: { id: string; name: string; city: string };
}

export interface Approval {
  id: string; kind: 'AI_RECOMMENDATION' | 'PART_TRANSFER' | 'ESCALATION'; status: 'PENDING' | 'APPROVED' | 'REJECTED';
  title: string; confidence: number | null; createdAt: string; decidedAt: string | null; payload: ApprovalPayload;
  appointment: { id: string; serviceType: string; vehicle: { make: string; model: string }; customer: { user: { name: string } } } | null;
  decidedBy: { name: string } | null;
  /** Why it is in the queue and what each button does, written by the server from what the approval holds. */
  explanation?: { situation: string; why: string[]; ifApproved: string[]; ifRejected: string[]; applies: boolean };
}

export interface Placement { appointmentId: string; techId: string; bayId: string; startMin: number; endMin: number }
export interface JobChange { appointmentId: string; before: Placement | null; after: Placement; explanation: string }
export interface WorkflowDecision {
  summary: string; primary: JobChange | null; changes: JobChange[]; chosenPart: PartOption | null; partOptions: PartOption[];
  solver: { status: string; objective: number | null; wallMs: number; jobsPlanned: number } | null;
  explanation: string[]; confidence: number; requiresApproval: boolean; approvalReasons: string[]; etaDeltaMin: number | null;
  customerMessage: { title: string; body: string; language: string } | null; analytics: Record<string, unknown>;
}
export interface ApprovalPayload { workflow?: 'PARTS_AGENT' | 'REPLAN'; [key: string]: unknown }


export interface AuditEntry { id: string; action: string; entity: string; entityId: string | null; detail: unknown; createdAt: string; user: { name: string; role: Role } | null }

/** Analytics computed from recorded visits, agent runs, disruptions and approvals. Null means nothing was recorded. */
export interface KpiResponse {
  days: number;
  series: {
    date: string; appointments: number; technicianUtil: number; agentRuns: number; replans: number; disruptions: number;
    disruptionsWithoutStaff: number; approvals: number; bookingSec: number | null; replanSec: number | null;
  }[];
  totals: { appointments: number; agentRuns: number; replans: number; disruptions: number; disruptionsWithoutStaff: number; disruptionsOpen: number; approvals: number; approvalsDecided: number };
  averages: {
    bookingSec: number | null; replanSec: number | null; partsAgentSec: number | null; technicianUtil: number | null;
    minutesToSettleDisruption: number | null; approvalsPerDisruption: number | null; approvalMinutes: number | null;
  };
  workflows: { workflow: string; runs: number; failed: number; avgSec: number | null }[];
  replanReasons: { why: string; count: number }[];
  disruptionTypes: { type: string; count: number }[];
}

