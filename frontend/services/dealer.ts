/** Admin portal API: dashboard, analytics, appointments, walk-ins, repairs, technicians, bays, inventory, approvals, agent runs and audit logs. */
import { api } from '@/lib/api';
import type {
  Appointment, Approval, AuditEntry, Bay, DashboardSummary, InventoryRow, KpiResponse, Paged,
  Replanned, Technician,
} from '@/types';

/** One day of the dealership calendar; days without jobs are not sent. */
export type CalendarDay = { date: string; jobs: number; online: number; walkIns: number; waiting: number; delayed: number };

export type WalkInRequest = { text: string } & (
  | { vehicleId: string }
  | {
    customer: { name: string; email: string; phone: string; language: string };
    vehicle: { registrationNo: string; make: string; model: string; year: number };
  }
);

export const dealerService = {
  summary: () => api.get<DashboardSummary>('/dashboard/summary'),
  kpis: (days = 30) => api.get<KpiResponse>(`/analytics/kpis?days=${days}`),

  appointments: (query = '') => api.getPaged<Paged<Appointment>>(`/appointments?pageSize=100${query}`).then((r) => r.data),
  walkIns: () => api.get<Appointment[]>('/appointments/walk-ins'),
  createWalkIn: (input: WalkInRequest) =>
    api.post<{ appointmentId: string; status: string; invite: 'SENT' | 'FAILED' | 'NOT_NEEDED' }>('/walk-ins', input),
  vehicleSearch: (search: string) =>
    api.getPaged<Paged<{ id: string; registrationNo: string; make: string; model: string; customer?: { user: { name: string } } }>>(
      `/vehicles?pageSize=8&search=${encodeURIComponent(search)}`,
    ).then((r) => r.data),

  technicians: () => api.get<Technician[]>('/technicians'),
  inviteTechnician: (input: { name: string; email: string; phone?: string; skills: string[] }) => api.post<{ technicianId: string; userId: string; email: string; status: string }>('/admin/technicians', input),
  resendInvite: (userId: string) => api.post<{ sent: boolean }>(`/admin/technicians/${userId}/resend-invite`),
  /** Leave takes its first and last day; visits booked on them are moved. */
  updateTechnician: (id: string, body: { status: Technician['status']; from?: string; until?: string }) => api.patch<Technician & { replanned: Replanned[] }>(`/technicians/${id}`, body),
  bays: () => api.get<Bay[]>('/bays'),
  baysOn: (date: string) => api.get<Bay[]>(`/bays?date=${date}`),
  bayCalendar: (month: string) => api.get<CalendarDay[]>(`/bays/calendar?month=${month}`),
  updateBay: (id: string, body: { status: Bay['status']; from?: string; until?: string }) => api.patch<Bay & { replanned: Replanned[] }>(`/bays/${id}`, body),

  inventory: (query: string) => api.getPaged<Paged<InventoryRow>>(`/inventory?${query}`),
  updateStock: (id: string, quantity: number) => api.patch<InventoryRow>(`/inventory/${id}`, { quantity }),

  approvals: (status = 'PENDING') => api.get<Approval[]>(`/approvals?status=${status}`),
  decide: (id: string, decision: 'APPROVED' | 'REJECTED') => api.post<Approval>(`/approvals/${id}/decision`, { decision }),

  auditLogs: () => api.get<AuditEntry[]>('/audit-logs'),
  aiStatus: () =>
    api.get<{ aiProvider: string; llmAvailable: boolean; speechToText: boolean; ocrEngine: string; confidenceThreshold: number }>('/ai/status'),


  advanceRepair: (appointmentId: string, note?: string) => api.post<{ stage: string }>(`/repairs/${appointmentId}/advance`, note ? { note } : {}),
  addRepairPhoto: (appointmentId: string, form: FormData) => api.post(`/repairs/${appointmentId}/media`, form),
};
