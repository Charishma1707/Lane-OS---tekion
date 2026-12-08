import type { Prisma } from '@prisma/client';
import { NotFoundError } from '../errors/AppError';
import type { InventoryRepository } from '../repositories/inventory.repository';
import type { ObservabilityRepository } from '../repositories/observability.repository';
import type { AuthUser } from '../types/auth';
import { pageMeta, parsePagination } from '../utils/pagination';

interface InventoryQuery {
  dealershipId?: string;
  search?: string;
  lowStock?: 'true' | 'false';
  page?: number;
  pageSize?: number;
}

/** Stock list and quantity changes for the dealer portal; every change is audited. */
export class InventoryService {
  constructor(
    private readonly inventory: InventoryRepository,
    private readonly audit: ObservabilityRepository,
  ) {}

  async list(defaultDealershipId: string, query: InventoryQuery) {
    const pagination = parsePagination(query as Record<string, unknown>, 25);
    const where: Prisma.InventoryItemWhereInput = {
      dealershipId: query.dealershipId ?? defaultDealershipId,
      ...(query.search
        ? { part: { OR: [{ name: { contains: query.search, mode: 'insensitive' } }, { sku: { contains: query.search, mode: 'insensitive' } }] } }
        : {}),
    };
    if (query.lowStock === 'true') {
      const lowIds = await this.inventory.lowStockIds(where.dealershipId as string);
      where.id = { in: lowIds.map((row) => row.id) };
    }
    const [items, total] = await this.inventory.list(where, pagination.skip, pagination.take);
    return { items, meta: pageMeta(pagination, total) };
  }

  async updateQuantity(actor: AuthUser, id: string, quantity: number) {
    if (!(await this.inventory.findById(id))) throw new NotFoundError('Inventory item');
    const updated = await this.inventory.updateQuantity(id, quantity);
    await this.audit.createAuditLog({ userId: actor.id, action: 'INVENTORY_UPDATED', entity: 'InventoryItem', entityId: id, detail: { quantity } });
    return updated;
  }
}
