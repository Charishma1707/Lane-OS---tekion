/** Check-in after a repair (/follow-ups): the customer's answer and the admin's overview and actions. */
import { api } from '@/lib/api';

export type FollowUpStatus = 'ASKED' | 'FINE' | 'PROBLEM' | 'BOOKED' | 'CLOSED';

export interface FollowUpVisit {
  appointmentId: string; service: string; date: string; customer: string; vehicle: string; registrationNo: string;
  technician: string | null; warrantyUntil: string | null;
}
export interface FollowUpRow extends FollowUpVisit {
  id: string; status: FollowUpStatus; sentAt: string; answeredAt: string | null; problem: string | null; comeback: boolean;
  hint: 'SAME_PART' | 'CHECK' | null; component: string | null; closedNote: string | null; rebookedId: string | null;
}
export interface PendingCheck { appointmentId: string; service: string; vehicle: string; sentAt: string }

export const followUpService = {
  mine: () => api.get<PendingCheck[]>('/follow-ups/mine'),
  answer: (appointmentId: string, input: { fine: boolean; problem?: string }) =>
    api.post<{ status: FollowUpStatus }>(`/follow-ups/visits/${appointmentId}/answer`, input),
  overview: () => api.get<{ due: FollowUpVisit[]; items: FollowUpRow[] }>('/follow-ups'),
  ask: (appointmentId: string) => api.post<{ status: FollowUpStatus }>(`/follow-ups/visits/${appointmentId}`, {}),
  book: (id: string, input: { date?: string }) => api.post<{ appointmentId: string }>(`/follow-ups/${id}/book`, input),
  close: (id: string, note: string) => api.post<{ status: FollowUpStatus }>(`/follow-ups/${id}/close`, { note }),
};
