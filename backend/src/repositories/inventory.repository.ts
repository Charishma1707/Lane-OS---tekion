import type { Prisma, PrismaClient } from '@prisma/client';

/** Stock rows per dealership and part. */
export class InventoryRepository {
  constructor(private readonly db: PrismaClient) {}

  list(where: Prisma.InventoryItemWhereInput, skip: number, take: number) {
    return this.db.$transaction([
      this.db.inventoryItem.findMany({
        where, skip, take, orderBy: [{ quantity: 'asc' }, { part: { name: 'asc' } }],
        include: { part: true, dealership: { select: { id: true, name: true, city: true } } },
      }),
      this.db.inventoryItem.count({ where }),
    ]);
  }

  findById(id: string) {
    return this.db.inventoryItem.findUnique({ where: { id } });
  }

  updateQuantity(id: string, quantity: number) {
    return this.db.inventoryItem.update({ where: { id }, data: { quantity }, include: { part: true } });
  }

  /** Low stock means at or below the reorder level; Prisma cannot compare two columns, so use SQL. */
  async lowStockCount(dealershipId: string): Promise<number> {
    const rows = await this.db.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM "InventoryItem" WHERE "dealershipId" = ${dealershipId} AND quantity <= "reorderLevel"`;
    return rows[0]?.n ?? 0;
  }

  async totals(dealershipId: string): Promise<{ total: number; inStock: number }> {
    const [total, inStock] = await Promise.all([
      this.db.inventoryItem.count({ where: { dealershipId } }),
      this.db.inventoryItem.count({ where: { dealershipId, quantity: { gt: 0 } } }),
    ]);
    return { total, inStock };
  }

  lowStockIds(dealershipId: string) {
    return this.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM "InventoryItem" WHERE "dealershipId" = ${dealershipId} AND quantity <= "reorderLevel"`;
  }
}
