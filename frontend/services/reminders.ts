/** Service-due reminders (/reminders): the customer's own and the admin's revenue overview. */
import { api } from '@/lib/api';
import type { BookingResult } from '@/services/customer';

export type ReminderReason = { kind: 'TIME'; months: number } | { kind: 'KM'; km: number; dueKm: number } | { kind: 'WARRANTY'; date: string };
export type ReminderStatus = 'DUE' | 'SENT' | 'BOOKED' | 'DISMISSED' | 'DONE_ELSEWHERE';

export interface DueService {
  id: string;
  service: { id: string; name: string };
  reason: ReminderReason;
  dueDate: string;
  dueKm: number | null;
  valueInr: number;
  overdue: boolean;
  vehicle: { id: string; label: string; registrationNo: string };
}

export interface ReminderRow extends DueService {
  status: ReminderStatus; sentAt: string | null; sendCount: number; evidence: string | null; appointmentId: string | null; customerName: string;
}

export interface ReminderOverview {
  running: boolean;
  lastRunAt: string | null;
  lastRun: { cars?: number; due?: number; sent?: number; doneElsewhere?: number; valueInr?: number } | null;
  totals: {
    openValueInr: number; dueThisMonthInr: number; open: number; sent: number; booked: number; bookedValueInr: number; earnedInr: number;
    doneElsewhere: number; dismissed: number; bookingRate: number | null;
  };
  items: ReminderRow[];
}

export const reminderService = {
  mine: (lang: string) => api.get<DueService[]>(`/reminders/mine?lang=${lang}`),
  dismiss: (id: string) => api.post<{ status: ReminderStatus }>(`/reminders/${id}/dismiss`, {}),
  book: (id: string, input: { preferredDate?: string }) => api.post<BookingResult>(`/reminders/${id}/book`, input),
  overview: (lang: string) => api.get<ReminderOverview>(`/reminders?lang=${lang}`),
  run: () => api.post<{ started: boolean }>('/reminders/run', {}),
};
