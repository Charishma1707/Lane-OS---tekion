import { BadRequestError, ConflictError, NotFoundError } from '../errors/AppError';
import type { WarehouseRepository } from '../repositories/warehouse.repository';
import type { WarehouseOrderRepository } from '../repositories/warehouseOrder.repository';
import { addMinutes } from '../utils/time';
import { matchPart } from './partSourcing.service';
import { straightLineKm, type RoutingProvider } from './routing';

const SHELF_MINUTES = 30;
const WAREHOUSES_TO_OFFER = 3;
type Position = { latitude: number; longitude: number };

export interface OrderInput { warehouseId: string; partId: string; quantity: number; appointmentId?: string }

/**
 * Parts the admin orders from a warehouse. Ordering moves nothing; receiving moves the stock to our shelf and
 * gives it to the jobs that are waiting for it.
 */
export class WarehouseOrderService {
  constructor(
    private readonly repo: WarehouseOrderRepository,
    private readonly stockRepo: Pick<WarehouseRepository, 'reserve'>,
    private readonly routing: RoutingProvider,
    private readonly review: { partArrived(appointmentId: string): Promise<void> },
    private readonly now: () => Date = () => new Date(),
  ) {}

  async place(userId: string, dealershipId: string, input: OrderInput) {
    const [warehouse, part] = await Promise.all([this.repo.warehouse(input.warehouseId), this.repo.part(input.partId)]);
    if (!warehouse) throw new NotFoundError('Warehouse');
    if (!part) throw new NotFoundError('Part');
    if (!warehouse.isActive) throw new BadRequestError(`${warehouse.name} is not in use`);

    let forDealership = dealershipId;
    if (input.appointmentId) {
      const job = await this.repo.job(input.appointmentId);
      if (!job) throw new NotFoundError('Appointment');
      if (job.status === 'CANCELLED' || job.status === 'COMPLETED') throw new BadRequestError('This job is closed');
      if (await this.repo.openOrderFor(job.id, part.id)) throw new ConflictError('This part is already on order for the job');
      forDealership = job.dealershipId;
    }

    const expectedAt = await this.arrival(warehouse, await this.position(forDealership));
    const order = await this.repo.createIfFree({ ...input, dealershipId: forDealership, orderedById: userId, expectedAt: expectedAt.at });
    if (!order) {
      const free = Math.max(await this.repo.free(warehouse.id, part.id), 0);
      throw new BadRequestError(`${warehouse.name} has only ${free} of this part free to order`);
    }
    return order;
  }

  /** The parts are here: stock moves once, then every job waiting for this part is checked again. */
  async receive(userId: string, orderId: string) {
    const order = await this.requireOrder(orderId);
    if (!(await this.repo.receive(orderId, userId, this.now()))) throw new ConflictError('This order is no longer open');

    // The job it was ordered for comes first, then whoever is due soonest.
    const waiting = (await this.forPart(order.dealershipId, order.partId)).sort((a, b) =>
      Number(b.appointmentId === order.appointmentId) - Number(a.appointmentId === order.appointmentId)
      || a.appointment.slotStart.getTime() - b.appointment.slotStart.getTime());
    const jobs = new Set<string>();
    for (const request of waiting) {
      const reserved = await this.stockRepo.reserve({
        partRequestId: request.id, partId: order.partId, dealershipId: order.dealershipId, warehouseId: null, quantity: request.quantity,
        distanceKm: null, driveMinutes: null, estimated: false, expectedAt: addMinutes(this.now(), SHELF_MINUTES),
      }).catch((error: Error) => { console.error('Could not set a received part aside:', error.message); return null; });
      if (reserved) jobs.add(request.appointmentId);
    }
    for (const appointmentId of jobs) {
      await this.review.partArrived(appointmentId).catch((error: Error) => console.error('Could not re-check the job:', error.message));
    }
    return { id: orderId, status: 'RECEIVED' as const, jobs: jobs.size };
  }

  /** A request whose part is on order is settled through the order, so the order is never left behind. */
  async assertNotOnOrder(requestId: string) {
    const request = await this.repo.request(requestId);
    if (!request) return;
    const part = matchPart(request.partName, await this.repo.compatibleParts(request.appointment.vehicle.model));
    if (part && (await this.repo.openOrderFor(request.appointmentId, part.id))) {
      throw new ConflictError('This part is on order. Mark the order received, or cancel the order, on the appointment or warehouse page.');
    }
  }

  async cancel(orderId: string) {
    await this.requireOrder(orderId);
    if (!(await this.repo.cancel(orderId))) throw new ConflictError('This order is no longer open');
    return { id: orderId, status: 'CANCELLED' as const };
  }

  async stock(warehouseId: string, search?: string) {
    await this.requireWarehouse(warehouseId);
    const [rows, open] = await Promise.all([this.repo.stock(warehouseId, search), this.repo.onOrder(warehouseId)]);
    const onOrder = new Map(open.map((o) => [o.partId, o._sum.quantity ?? 0]));
    return rows.map((row) => ({ id: row.id, partId: row.partId, quantity: row.quantity, onOrder: onOrder.get(row.partId) ?? 0, part: row.part }));
  }

  async orders(warehouseId: string) {
    await this.requireWarehouse(warehouseId);
    return this.repo.orders(warehouseId);
  }

  /** For each part a job still lacks: what is already on its way, or where it can be ordered from. */
  async missingParts(appointmentId: string) {
    const job = await this.repo.job(appointmentId);
    if (!job) throw new NotFoundError('Appointment');
    if (!job.partRequests.length) return [];
    const compatible = await this.repo.compatibleParts(job.vehicle.model);
    const to = await this.position(job.dealershipId).catch(() => null);

    return Promise.all(job.partRequests.map(async (request) => {
      const base = { requestId: request.id, partName: request.partName, quantity: request.quantity };
      if (request.reservation) {
        const { warehouse, expectedAt } = request.reservation;
        return { ...base, partId: request.reservation.partId, reserved: { from: warehouse?.name ?? 'Our own store', expectedAt }, order: null, options: [] };
      }
      const part = matchPart(request.partName, compatible);
      if (!part) return { ...base, partId: null, reserved: null, order: null, options: [] };
      const open = await this.repo.openOrderFor(job.id, part.id);
      if (open) return { ...base, partId: part.id, reserved: null, order: { id: open.id, from: open.warehouse.name, expectedAt: open.expectedAt }, options: [] };
      return { ...base, partId: part.id, reserved: null, order: null, options: to ? await this.options(part.id, request.quantity, to) : [] };
    }));
  }

  /** Waiting requests for this part, matched the same way as on the job page. */
  private async forPart(dealershipId: string, partId: string) {
    const waiting = await this.repo.waitingRequests(dealershipId);
    const catalogue = new Map<string, Awaited<ReturnType<WarehouseOrderRepository['compatibleParts']>>>();
    for (const model of new Set(waiting.map((r) => r.appointment.vehicle.model))) catalogue.set(model, await this.repo.compatibleParts(model));
    return waiting.filter((r) => matchPart(r.partName, catalogue.get(r.appointment.vehicle.model)!)?.id === partId);
  }

  private async options(partId: string, quantity: number, to: Position) {
    const holding = await this.repo.holding(partId);
    const free = await Promise.all(holding.map(async (h) => ({ warehouse: h.warehouse, available: await this.repo.free(h.warehouseId, partId) })));
    const nearest = free.filter((f) => f.available >= quantity)
      .sort((a, b) => straightLineKm(a.warehouse, to) - straightLineKm(b.warehouse, to)).slice(0, WAREHOUSES_TO_OFFER);
    const options = await Promise.all(nearest.map(async ({ warehouse, available }) => {
      const { at, distanceKm, estimated } = await this.arrival(warehouse, to);
      return { warehouseId: warehouse.id, name: warehouse.name, city: warehouse.city, available, distanceKm, estimated, expectedAt: at };
    }));
    return options.sort((a, b) => a.expectedAt.getTime() - b.expectedAt.getTime());
  }

  private async arrival(warehouse: Position & { dispatchHours: number }, to: Position) {
    const travel = await this.routing.travel(warehouse, to);
    return { at: addMinutes(this.now(), warehouse.dispatchHours * 60 + travel.driveMinutes), distanceKm: travel.distanceKm, estimated: travel.estimated };
  }

  /** Without the service centre's position no arrival time can be worked out, and one is never made up. */
  private async position(dealershipId: string): Promise<Position> {
    const found = await this.repo.dealership(dealershipId);
    if (found?.latitude == null || found.longitude == null) throw new BadRequestError('The service centre has no map position, so an arrival time cannot be worked out');
    return { latitude: found.latitude, longitude: found.longitude };
  }

  private async requireWarehouse(id: string) {
    if (!(await this.repo.warehouse(id))) throw new NotFoundError('Warehouse');
  }

  private async requireOrder(id: string) {
    const order = await this.repo.order(id);
    if (!order) throw new NotFoundError('Order');
    return order;
  }
}
