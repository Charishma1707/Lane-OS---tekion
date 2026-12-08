import { ConflictError, NotFoundError, BadRequestError } from '../errors/AppError';
import type { WarehouseRepository } from '../repositories/warehouse.repository';
import { addMinutes } from '../utils/time';
import { straightLineKm, type RoutingProvider } from './routing';

const SHELF_MINUTES = 30; // fetching a part from the service centre's own store
const ROUTES_TO_CHECK = 3; // only the closest warehouses are sent to the map service

export interface Sourced {
  partName: string; source: 'IN_HOUSE' | 'WAREHOUSE' | 'NOT_FOUND';
  warehouseName?: string; distanceKm?: number; driveMinutes?: number; estimated?: boolean; expectedAt?: Date;
}

const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);

/** Finds the one part the technician meant. If two parts fit equally well, it is left for a person to decide. */
export function matchPart<T extends { name: string; sku: string }>(typed: string, parts: T[]): T | null {
  const exact = parts.find((p) => p.name.toLowerCase() === typed.trim().toLowerCase() || p.sku.toLowerCase() === typed.trim().toLowerCase());
  if (exact) return exact;
  const wanted = words(typed);
  const fits = parts.filter((p) => { const have = words(p.name); return wanted.length > 0 && wanted.every((w) => have.includes(w)); });
  return fits.length === 1 ? fits[0] : null;
}

/** Own shelf first, otherwise the warehouse that can deliver soonest. The stock is reserved at once. */
export class PartSourcingService {
  constructor(private readonly repo: WarehouseRepository, private readonly routing: RoutingProvider, private readonly now: () => Date = () => new Date()) {}

  async options(vehicleModel: string) {
    return this.repo.compatibleParts(vehicleModel);
  }

  async source(request: { id: string; partName: string; quantity: number }, job: { dealershipId: string; vehicleModel: string }): Promise<Sourced> {
    const part = matchPart(request.partName, await this.repo.compatibleParts(job.vehicleModel));
    const missing: Sourced = { partName: request.partName, source: 'NOT_FOUND' };
    if (!part) return missing;
    const base = { partRequestId: request.id, partId: part.id, dealershipId: job.dealershipId, quantity: request.quantity };

    const own = await this.repo.ownStock(job.dealershipId, part.id);
    if (own && own.quantity >= request.quantity) {
      const expectedAt = addMinutes(this.now(), SHELF_MINUTES);
      if (await this.repo.reserve({ ...base, warehouseId: null, distanceKm: null, driveMinutes: null, estimated: false, expectedAt })) {
        return { partName: part.name, source: 'IN_HOUSE', expectedAt };
      }
    }

    const dealership = await this.repo.dealership(job.dealershipId);
    if (dealership?.latitude == null || dealership.longitude == null) return missing;
    const to = { latitude: dealership.latitude, longitude: dealership.longitude };
    const nearest = (await this.repo.warehousesWith(part.id, request.quantity)).sort((a, b) => straightLineKm(a, to) - straightLineKm(b, to)).slice(0, ROUTES_TO_CHECK);
    const options = await Promise.all(nearest.map(async (warehouse) => {
      const travel = await this.routing.travel(warehouse, to);
      return { warehouse, travel, expectedAt: addMinutes(this.now(), warehouse.dispatchHours * 60 + travel.driveMinutes) };
    }));
    for (const { warehouse, travel, expectedAt } of options.sort((a, b) => a.expectedAt.getTime() - b.expectedAt.getTime())) {
      if (await this.repo.reserve({ ...base, warehouseId: warehouse.id, ...travel, expectedAt })) {
        return { partName: part.name, source: 'WAREHOUSE', warehouseName: warehouse.name, ...travel, expectedAt };
      }
    }
    return missing;
  }

  // ------------------------------------------------------------------ admin
  async warehouses() {
    return (await this.repo.list()).map(({ stock, ...w }) => ({ ...w, partsInStock: stock.filter((s) => s.quantity > 0).length, units: stock.reduce((n, s) => n + s.quantity, 0) }));
  }

  requests() {
    return this.repo.requests();
  }

  async decide(id: string, action: 'ARRIVED' | 'REJECTED') {
    const request = await this.repo.request(id);
    if (!request) throw new NotFoundError('Part request');
    if (request.status === 'REJECTED') throw new ConflictError('This request was already cancelled');
    if (action === 'ARRIVED' && request.status === 'ARRIVED') throw new BadRequestError('This part is already marked as arrived');
    await (action === 'ARRIVED' ? this.repo.markArrived(id) : this.repo.reject(id));
    return request;
  }
}
