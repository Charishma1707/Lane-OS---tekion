/** Services in a visit (/visit-services): the list to choose from, booking from it, and services added during a visit. */
import { api } from '@/lib/api';
import type { BookingResult } from '@/services/customer';

export interface ServiceOption {
  id: string; code: string; name: string; description: string; category: string; durationMin: number; priceFromInr: number; safetyCritical: boolean;
}
export interface ServiceOptions {
  mainId: string | null; // the service the problem chat found, if any
  recommended: { id: string; why: 'DUE' | 'RELATED' }[];
  services: ServiceOption[];
}
/** One service picked for a booking; `recommended` when it came from our suggestions. */
export interface PickedService { serviceTypeId: string; recommended?: boolean }
export interface VisitServiceRow {
  id: string; serviceTypeId: string | null; name: string; origin: 'MAIN' | 'RECOMMENDED' | 'CUSTOMER_ADDED' | 'TECHNICIAN_ADDED';
  approval: 'PENDING' | 'APPROVED' | 'DECLINED' | null; reason: string | null; durationMin: number; priceInr: number; counted: boolean;
}
export interface DirectBookingInput {
  vehicleId: string; services: PickedService[]; preferredDate?: string; preferredTime?: string; customerNote?: string; technicianId?: string;
}

const query = (values: Record<string, string | undefined>) =>
  Object.entries(values).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&');

export const visitServices = {
  options: (input: { vehicleId?: string; diagnosisId?: string; lang: string }) => api.get<ServiceOptions>(`/visit-services/options?${query(input)}`),
  book: (input: DirectBookingInput) => api.post<BookingResult>('/visit-services/book', input as unknown as Record<string, unknown>),
  list: (appointmentId: string, lang: string) => api.get<VisitServiceRow[]>(`/visit-services/${appointmentId}?lang=${lang}`),
  add: (appointmentId: string, input: { serviceTypeId: string; reason: string }) => api.post<{ id: string }>(`/visit-services/${appointmentId}`, input),
  answer: (appointmentId: string, lineId: string, approve: boolean) => api.post<{ id: string }>(`/visit-services/${appointmentId}/${lineId}/answer`, { approve }),
};
