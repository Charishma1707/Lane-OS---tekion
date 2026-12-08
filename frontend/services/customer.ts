/** Customer portal API: vehicles and their documents, problem chats, bookings, appointments and notifications. */
import { api } from '@/lib/api';
import type {
  AppNotification, Appointment, VehicleDocument, AppointmentDetail, ChatSummary, Complaint, EmailLog, Paged, Timeline, Vehicle, WorkflowDecision,
} from '@/types';

export interface VehicleInput {
  registrationNo: string; make: string; model: string; year: number; odometerKm: number; vin?: string; variant?: string; fuelType?: string;
  transmission?: string; insuranceProvider?: string; insurancePolicyNo?: string; insuranceExpires?: string; warrantyExpires?: string;
  lastServiceName?: string; lastServiceDate?: string;
}
/** What was found written on an uploaded certificate or invoice, for the customer to check. */
export interface VehicleReading {
  documentType: 'REGISTRATION' | 'INVOICE' | 'OTHER';
  fields: Partial<Record<'registrationNo' | 'make' | 'model' | 'fuelType' | 'lastServiceDate' | 'lastServiceName', string> & Record<'year' | 'odometerKm', number>>;
}
export interface BookingInput {
  diagnosisId: string; preferredDate?: string; preferredTime?: string; customerNote?: string; technicianId?: string;
  extraServices?: { serviceTypeId: string; recommended?: boolean }[]; // more services in the same visit
}
export interface BookingResult { appointmentId: string; status: string; requiresApproval: boolean; decision: WorkflowDecision }
export interface ServiceDocument { id: string; url: string; kind: string; ocrText: string | null; createdAt: string }
export interface VehicleHistory {
  repairs: { id: string; fault: string; summary: string; costInr: number; performedAt: string; fromCustomer?: boolean }[];
  appointments: { id: string; serviceType: string; status: string; slotStart: string; invoice: { totalInr: number } | null }[];
}

export const customerService = {
  vehicles: () => api.getPaged<Paged<Vehicle>>('/vehicles?pageSize=100').then((r) => r.data),
  vehicle: (id: string) => api.get<Vehicle>(`/vehicles/${id}`),
  createVehicle: (input: VehicleInput) => api.post<Vehicle>('/vehicles', input as unknown as Record<string, unknown>),
  readVehicleDocument: (form: FormData) => api.post<VehicleReading>('/vehicles/read-document', form),
  vehicleDocuments: (vehicleId: string, query: { type?: string; q?: string }) => {
    const params = new URLSearchParams({ pageSize: '100', ...(query.type ? { type: query.type } : {}), ...(query.q ? { q: query.q } : {}) });
    return api.getPaged<Paged<VehicleDocument>>(`/vehicles/${vehicleId}/documents?${params}`).then((r) => r.data);
  },
  vehicleDocumentSummary: (vehicleId: string) => api.get<Record<string, number>>(`/vehicles/${vehicleId}/documents/summary`),
  uploadVehicleDocument: (vehicleId: string, form: FormData) => api.post<VehicleDocument>(`/vehicles/${vehicleId}/documents`, form),
  deleteVehicleDocument: (vehicleId: string, documentId: string) => api.delete<void>(`/vehicles/${vehicleId}/documents/${documentId}`),
  vehicleHistory: (id: string) => api.get<VehicleHistory>(`/vehicles/${id}/history`),

  chats: () => api.get<ChatSummary[]>('/complaints'),
  complaint: (id: string) => api.get<Complaint>(`/complaints/${id}`),
  submitComplaint: (form: FormData) => api.post<{ complaint: Complaint; voice: { engine: string; language: string } | null }>('/complaints', form),
  answerComplaint: (id: string, form: FormData) => api.post<{ complaint: Complaint }>(`/complaints/${id}/answer`, form),
  book: (input: BookingInput) => api.post<BookingResult>('/appointments', input as unknown as Record<string, unknown>),

  appointments: (query = '') => api.getPaged<Paged<Appointment>>(`/appointments?pageSize=100${query}`).then((r) => r.data),
  appointment: (id: string) => api.get<AppointmentDetail>(`/appointments/${id}`),
  timeline: (id: string) => api.get<Timeline>(`/appointments/${id}/timeline`),
  cancel: (id: string) => api.post<Appointment>(`/appointments/${id}/cancel`),

  notifications: () => api.getPaged<Paged<AppNotification>>('/notifications?pageSize=50'),
  emails: () => api.get<EmailLog[]>('/notifications/emails'),
  markRead: (id: string) => api.post<void>(`/notifications/${id}/read`),
  markAllRead: () => api.post<void>('/notifications/read-all'),

  documents: () => api.get<ServiceDocument[]>('/documents'),
};
