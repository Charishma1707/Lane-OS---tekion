/** Extra parts found during a repair (/extra-parts): list, answer, drop and the technician's voice note. */
import { api } from '@/lib/api';

export interface ExtraPartRow {
  id: string; partName: string; quantity: number; reason: string; approval: 'PENDING' | 'APPROVED' | 'DECLINED' | 'DROPPED';
  priceInr: number | null; gstInr: number | null; totalInr: number | null; voiceUrl: string | null; technician: string | null;
}
type Answered = { id: string; approval: ExtraPartRow['approval'] };

export const extraPartService = {
  list: (appointmentId: string) => api.get<ExtraPartRow[]>(`/extra-parts/${appointmentId}`),
  answer: (appointmentId: string, requestId: string, input: { approve: boolean; priceInr?: number }) =>
    api.post<Answered>(`/extra-parts/${appointmentId}/${requestId}/answer`, input),
  drop: (appointmentId: string, requestId: string) => api.post<Answered>(`/extra-parts/${appointmentId}/${requestId}/drop`, {}),
  voice: (appointmentId: string, requestId: string, audio: Blob) => {
    const form = new FormData();
    form.append('file', audio, 'explanation.webm');
    return api.post<{ id: string }>(`/extra-parts/${appointmentId}/${requestId}/voice`, form);
  },
};
