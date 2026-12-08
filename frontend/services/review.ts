/** Technician and admin review of a new booking: load the options and submit a decision. */
import { api } from '@/lib/api';
import type { WorkState } from '@/types';

export type Severity = 'LOW' | 'MEDIUM' | 'HIGH';
export interface ReviewOptions {
  workState: WorkState | null;
  current: { fault: string; severity: Severity; minutes: number; costInr: number; parts: { partId: string; quantity: number; name: string }[] };
  faults: { fault: string; serviceType: string; minutes: number }[];
  parts: { id: string; name: string; priceInr: number }[];
}
/** Empty approves the job as it is. */
export interface ReviewRequest { fault?: string; parts?: { partId: string; quantity: number }[]; minutes?: number; severity?: Severity; note?: string }
export type ReviewResult = { workState: WorkState };

const body = (value: unknown) => value as Record<string, unknown>;

export const reviewService = {
  technician: {
    load: (id: string) => api.get<ReviewOptions>(`/technician/jobs/${id}/review`),
    submit: (id: string, input: ReviewRequest) => api.post<ReviewResult>(`/technician/jobs/${id}/review`, body(input)),
  },
  desk: {
    load: (id: string) => api.get<ReviewOptions>(`/appointments/${id}/review`),
    submit: (id: string, input: ReviewRequest) => api.post<ReviewResult>(`/appointments/${id}/review`, body(input)),
  },
  /** The customer's answer to a changed visit (the desk can record it for them). */
  decide: (id: string, date?: string) => api.post<ReviewResult>(`/appointments/${id}/decision`, body(date ? { date } : {})),
};
