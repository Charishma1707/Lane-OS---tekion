/** Technician portal API (/technician): profile, dashboard, jobs and repair actions. */
import { api } from '@/lib/api';
import type { VisitChangeDetail, RepairStage, VehicleDocument, WorkState } from '@/types';

export interface JobSummary {
  id: string; serviceType: string; status: string; slotStart: string; slotEnd: string; stage: RepairStage | null; workState?: WorkState | null; customerName: string; customerLanguage: string;
  vehicle: { label: string; registrationNo: string }; bay: string | null; fault: string | null; severity: 'LOW' | 'MEDIUM' | 'HIGH' | null; confidence: number | null;
}
export interface Dashboard {
  technician: { id: string; name: string; status: string; skills: string[] };
  counts: { today: number; done: number; upcoming: number; pending: number; queue: number };
  today: JobSummary[]; upcoming: JobSummary[]; pending: JobSummary[]; queue: JobSummary[];
}
export type JobScope = 'today' | 'upcoming' | 'pending' | 'queue' | 'all';
export interface JobDetail {
  id: string; serviceType: string; status: string; slotStart: string; slotEnd: string; stage: RepairStage; allowedNextStages: RepairStage[]; bay: { code: string } | null;
  customerNote: string | null; workState?: WorkState | null; change?: VisitChangeDetail | null;
  brief: { summary: string; likelyCauses: { fault: string; probability: number }[]; facts: { key: string; value: string }[]; unknown: string[]; firstChecks: string[]; safetyNotes: string[]; photoCount: number } | null;
  outcome: { actualFault: string | null; predictedFault: string | null; correct: boolean | null; note: string | null } | null;
  faultOptions: string[];
  customer: { name: string; phone: string | null; language: string };
  vehicle: { id: string; registrationNo: string; make: string; model: string; variant?: string | null; year: number; fuelType?: string | null; transmission?: string | null; odometerKm: number; warrantyExpires: string | null };
  complaint: { text: string; transcript: string | null; language: string; images: { id: string; url: string; visionSummary: string | null; unavailable?: boolean }[] } | null;
  diagnosis: { fault: string; severity: 'LOW' | 'MEDIUM' | 'HIGH'; confidence: number | null; explanation: string; estimatedMinutes: number; requiresApproval: boolean; parts: { id: string; name: string; sku: string; quantity: number; safetyCritical: boolean }[] } | null;
  history: { visits: { id: string; serviceType: string; slotStart: string; status: string }[]; repairs: { id: string; fault: string; summary: string; performedAt: string }[] };
  documents: VehicleDocument[];
  procedure: { title: string; heading: string; snippet: string; source: string }[];
  repair: { events: { id: string; stage: RepairStage; note: string; createdAt: string }[]; images: { id: string; url: string; caption: string | null }[]; notes: { id: string; text: string; visibleToCustomer: boolean; createdAt: string }[] } | null;
  partRequests: { id: string; partName: string; quantity: number; reason: string; status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'ORDERED' | 'ARRIVED'; createdAt: string; reservation?: { warehouse: { name: string } | null; distanceKm: number | null; estimated: boolean; expectedAt: string } | null }[];
  partOptions: string[];
}
export interface TechnicianProfile {
  id: string; name: string; skills: string[]; languages: string[]; specializations: string[]; certifications: { name: string; issuer?: string; year?: number }[];
  experienceYears: number; bio: string | null; photoUrl?: string | null; status: 'ON_SHIFT' | 'ON_LEAVE'; shiftStartMin: number; shiftEndMin: number;
}
export type ProfileUpdate = Partial<Omit<TechnicianProfile, 'id' | 'name' | 'status'>>;

const body = (v: unknown) => v as Record<string, unknown>;

export const technicianService = {
  uploadProfilePhoto: (file: File) => { const f = new FormData(); f.append('file', file); return api.post<{ photoUrl: string | null }>('/technician/profile/photo', f); },
  dashboard: () => api.get<Dashboard>('/technician/dashboard'),
  jobs: (scope: JobScope) => api.get<JobSummary[]>(`/technician/jobs?scope=${scope}`),
  job: (id: string) => api.get<JobDetail>(`/technician/jobs/${id}`),
  setStage: (id: string, stage: RepairStage, note?: string) => api.post<{ stage: RepairStage }>(`/technician/jobs/${id}/stage`, body({ stage, note: note || undefined })),
  recordOutcome: (id: string, actualFault: string, note?: string) => api.post<unknown>(`/technician/jobs/${id}/outcome`, body({ actualFault, note })),
  addNote: (id: string, text: string, visibleToCustomer: boolean) => api.post<unknown>(`/technician/jobs/${id}/notes`, body({ text, visibleToCustomer })),
  requestParts: (id: string, items: { partName: string; quantity: number; reason: string }[]) => api.post<unknown>(`/technician/jobs/${id}/parts`, body({ items })),
  changeEta: (id: string, addMinutes: number, reason: string) => api.post<unknown>(`/technician/jobs/${id}/eta`, body({ addMinutes, reason })),
  message: (id: string, text: string) => api.post<unknown>(`/technician/jobs/${id}/message`, body({ text })),
  uploadPhoto: (id: string, file: File, caption?: string) => { const f = new FormData(); f.append('file', file); if (caption) f.append('caption', caption); return api.post<unknown>(`/technician/jobs/${id}/photos`, f); },
  uploadReport: (id: string, file: File, title?: string) => { const f = new FormData(); f.append('file', file); if (title) f.append('title', title); return api.post<unknown>(`/technician/jobs/${id}/inspection-report`, f); },
  profile: () => api.get<TechnicianProfile>('/technician/profile'),
  skills: () => api.get<{ code: string; name: string }[]>('/technician/skills'),
  updateProfile: (input: ProfileUpdate) => api.patch<TechnicianProfile>('/technician/profile', body(input)),
  describeSkills: (text: string) => api.post<{ text: string; suggestedSkills: string[] }>('/technician/profile/describe', body({ text })),
  describeSkillsByVoice: (audio: Blob) => { const f = new FormData(); f.append('file', audio, 'expertise.webm'); return api.post<{ text: string; suggestedSkills: string[] }>('/technician/profile/voice', f); },
};
