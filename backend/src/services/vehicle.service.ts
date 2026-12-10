import { randomBytes } from 'node:crypto';
import { FROM_CUSTOMER_DOCUMENT } from '../config/serviceCatalog';
import { ConflictError, ForbiddenError, NotFoundError } from '../errors/AppError';
import type { VehicleRepository } from '../repositories/vehicle.repository';
import type { AuthUser } from '../types/auth';
import { pageMeta, parsePagination } from '../utils/pagination';
import type { CreateVehicleInput, UpdateVehicleInput } from '../validators/vehicle.validator';
import { assertCanAccessCustomer, isStaff, NO_MATCH } from './access';

/** A customer's vehicles: list, add, edit, remove and service history. Staff see every vehicle. */
export class VehicleService {
  constructor(private readonly vehicles: VehicleRepository) {}

  async list(actor: AuthUser, query: Record<string, unknown>) {
    const pagination = parsePagination(query);
    const search = typeof query.search === 'string' ? query.search.trim() : '';
    const where = {
      ...(isStaff(actor) ? {} : actor.role === 'TECHNICIAN'
        ? { appointments: { some: { technicianId: actor.technicianId ?? NO_MATCH } } }
        : { customerId: actor.customerId ?? NO_MATCH }),
      ...(search
        ? { OR: [{ registrationNo: { contains: search, mode: 'insensitive' as const } }, { model: { contains: search, mode: 'insensitive' as const } }] }
        : {}),
    };
    const [items, total] = await this.vehicles.list(where, pagination.skip, pagination.take);
    return { items, meta: pageMeta(pagination, total) };
  }

  async get(actor: AuthUser, id: string) {
    const vehicle = await this.vehicles.findById(id);
    if (!vehicle) throw new NotFoundError('Vehicle');
    if (actor.role === 'TECHNICIAN' && actor.technicianId && (await this.vehicles.technicianHasJob(id, actor.technicianId))) return vehicle;
    assertCanAccessCustomer(actor, vehicle.customerId);
    return vehicle;
  }

  async create(actor: AuthUser, input: CreateVehicleInput) {
    if (!actor.customerId) throw new ForbiddenError('Only customers can register vehicles');
    await this.assertNoClash(actor, input.registrationNo, input.vin);
    const { lastServiceName, lastServiceDate, ...vehicle } = input;
    return this.vehicles.create({
      ...vehicle,
      // A real VIN is optional at registration; generate a clearly-synthetic placeholder to keep the unique column valid.
      vin: input.vin ?? `PENDING${randomBytes(5).toString('hex').toUpperCase()}`,
      customerId: actor.customerId,
      // A past service is only worth keeping with both its name and date. We did not do it, so it carries no price.
      ...(lastServiceName && lastServiceDate
        ? { history: { create: { fault: lastServiceName, summary: FROM_CUSTOMER_DOCUMENT, costInr: 0, performedAt: lastServiceDate } } }
        : {}),
    });
  }

  async update(actor: AuthUser, id: string, input: UpdateVehicleInput) {
    await this.get(actor, id);
    return this.vehicles.update(id, input);
  }

  /** Number and VIN are unique: say plainly which one is taken, and whose, instead of a database error. */
  private async assertNoClash(actor: AuthUser, registrationNo: string | undefined, vin: string | undefined, exceptId?: string) {
    const clash = await this.vehicles.findClash(registrationNo, vin, exceptId);
    if (!clash) return;
    const sameNumber = !!registrationNo && clash.registrationNo.toUpperCase() === registrationNo.toUpperCase();
    const what = sameNumber ? `The vehicle number ${clash.registrationNo}` : 'This VIN';
    if (clash.customerId === actor.customerId) throw new ConflictError(`${what} is already on one of your vehicles. Open it from My vehicles instead of adding it again.`);
    throw new ConflictError(`${what} is already registered to another account. Check the ${sameNumber ? 'number' : 'VIN'}, or ask the workshop to move the car to you.`);
  }

  async remove(actor: AuthUser, id: string) {
    await this.get(actor, id);
    await this.vehicles.delete(id);
  }

  async history(actor: AuthUser, id: string) {
    await this.get(actor, id);
    const { repairs, appointments } = await this.vehicles.history(id);
    return { repairs: repairs.map((r) => ({ ...r, fromCustomer: r.summary === FROM_CUSTOMER_DOCUMENT })), appointments };
  }
}
