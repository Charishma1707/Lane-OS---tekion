/** Technician directory (/directory): technicians customers can choose, check-ups and visit ratings. */
import { api } from '@/lib/api';

export interface TechnicianCardData {
  id: string; name: string; photoUrl: string | null; skills: string[]; languages: string[]; specializations: string[]; experienceYears: number; bio: string | null;
  shiftStartMin: number; shiftEndMin: number; accepting: boolean; rating: { average: number | null; count: number }; nextFree: string | null;
}
export interface FreeDay { date: string; times: string[] }
export interface TechnicianService { id: string; name: string; description: string; durationMin: number; priceFromInr: number }
export interface TechnicianVisit {
  appointmentId: string; service: string; date: string; vehicle: string; totalInr: number | null; rating: { stars: number; comment: string | null } | null;
}
export interface TechnicianDetail extends TechnicianCardData {
  services: TechnicianService[];
  myVisits: TechnicianVisit[];
  days: FreeDay[];
  reviews: { stars: number; comment: string | null; createdAt: string }[];
}
export interface CheckupInput { vehicleId: string; date: string; time: string; problem: string; extraServices?: { serviceTypeId: string; recommended?: boolean }[] }
export interface VisitRating { stars: number; comment: string | null }

const body = (v: unknown) => v as Record<string, unknown>;

export const technicianDirectory = {
  list: (lang: string) => api.get<TechnicianCardData[]>(`/directory/technicians?lang=${lang}`),
  detail: (id: string, lang: string) => api.get<TechnicianDetail>(`/directory/technicians/${id}?lang=${lang}`),
  checkup: (id: string, input: CheckupInput) => api.post<{ appointmentId: string }>(`/directory/technicians/${id}/checkups`, body(input)),
  rate: (appointmentId: string, input: { stars: number; comment?: string }) => api.post<VisitRating>(`/directory/visits/${appointmentId}/rating`, body(input)),
};
