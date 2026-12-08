/** Warehouses and parts API (/parts): stock, orders, part requests and late-part handling. */
import { api } from '@/lib/api';

export interface Warehouse { id: string; name: string; city: string; latitude: number; longitude: number; dispatchHours: number; isActive: boolean; partsInStock: number; units: number }
export interface StockRow { id: string; partId: string; quantity: number; onOrder: number; part: { name: string; sku: string } }
export interface PartRequestRow {
  id: string; partName: string; quantity: number; reason: string; status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'ORDERED' | 'ARRIVED'; createdAt: string;
  appointment: { serviceType: string; vehicle: { registrationNo: string } };
  reservation: { distanceKm: number | null; driveMinutes: number | null; estimated: boolean; expectedAt: string; warehouse: { name: string } | null; part: { name: string; sku: string } } | null;
}
export interface WarehouseOrderRow {
  id: string; quantity: number; status: 'ORDERED' | 'RECEIVED' | 'CANCELLED'; expectedAt: string; createdAt: string;
  part: { name: string; sku: string };
  appointment: { id: string; serviceType: string; vehicle: { registrationNo: string } } | null;
}
/** A part a job still lacks: already on its way, or the warehouses it can be ordered from. */
export interface MissingPart {
  requestId: string; partId: string | null; partName: string; quantity: number;
  reserved: { from: string; expectedAt: string } | null;
  order: { id: string; from: string; expectedAt: string } | null;
  options: { warehouseId: string; name: string; city: string; available: number; distanceKm: number; estimated: boolean; expectedAt: string }[];
}
export interface NewOrder { warehouseId: string; partId: string; quantity: number; appointmentId?: string }


export const warehouseService = {
  /** The part did not come: move its arrival by these days; visits that need it earlier get a new time. */
  delay: (requestId: string, days: number) => api.post<{ expectedAt: string; rescheduled: 'ASKED' | 'MOVED' | 'NO_TIME' | 'UNCHANGED' | 'NOT_NEEDED' }>(`/parts/part-requests/${requestId}/delay`, { days }),
  list: () => api.get<Warehouse[]>('/parts/warehouses'),
  stock: (id: string, search: string) => api.get<StockRow[]>(`/parts/warehouses/${id}/stock${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  orders: (id: string) => api.get<WarehouseOrderRow[]>(`/parts/warehouses/${id}/orders`),
  order: (input: NewOrder) => api.post<{ id: string }>('/parts/warehouse-orders', { ...input }),
  decideOrder: (id: string, action: 'RECEIVED' | 'CANCELLED') => api.post<{ id: string }>(`/parts/warehouse-orders/${id}/decision`, { action }),
  missing: (appointmentId: string) => api.get<MissingPart[]>(`/parts/jobs/${appointmentId}`),
  requests: () => api.get<PartRequestRow[]>('/parts/part-requests'),
  decide: (id: string, action: 'ARRIVED' | 'REJECTED') => api.post<{ id: string }>(`/parts/part-requests/${id}/decision`, { action }),
};
