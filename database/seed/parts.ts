/** Suppliers, parts catalogue and inventory across the primary dealership and two sister stores. */
import { PartSourceKind } from '@prisma/client';
import { PART_TEMPLATES, VEHICLE_MODELS } from './catalog';
import { chunk, faker, int, newId, pick, shuffle } from './helpers';
import type { SeedContext } from './types';

const SUPPLIER_COUNT = 50;
const LOW_STOCK_ITEMS_AT_PRIMARY = 6; // the demo brake pad is the 7th low-stock item

async function seedSuppliers(ctx: SeedContext): Promise<void> {
  const kinds = [PartSourceKind.VENDOR, PartSourceKind.VENDOR, PartSourceKind.MARKETPLACE, PartSourceKind.REFURBISHED];
  const suffix = ['Auto Components', 'Spares', 'Motor Parts', 'Auto Traders', 'Distributors'];
  const rows = Array.from({ length: SUPPLIER_COUNT }, () => {
    const kind = pick(kinds);
    return {
      id: newId(),
      name: `${faker.company.name().split(',')[0]} ${pick(suffix)}`,
      city: pick(['Pune', 'Mumbai', 'Chennai', 'Delhi', 'Ahmedabad', 'Bengaluru', 'Hyderabad', 'Gurugram']),
      kind,
      leadTimeHrs: kind === PartSourceKind.MARKETPLACE ? int(4, 12) : kind === PartSourceKind.REFURBISHED ? int(6, 24) : int(12, 72),
      reliability: Number((0.78 + Math.random() * 0.2).toFixed(2)),
    };
  });
  await ctx.prisma.supplier.createMany({ data: rows });
  ctx.supplierIds = rows.map((r) => r.id);
}

async function seedPartsCatalogue(ctx: SeedContext): Promise<void> {
  const rows = VEHICLE_MODELS.flatMap((vehicle) =>
    PART_TEMPLATES.map((template) => ({
      id: newId(),
      sku: `${vehicle.code}-${template.code}`,
      name: `${vehicle.make} ${vehicle.model} ${template.name}`,
      category: template.category,
      unitPriceInr: Math.round((template.basePriceInr * vehicle.priceFactor) / 10) * 10,
      safetyCritical: template.safetyCritical,
      compatibleModels: [vehicle.model],
      // extra fields are kept only for the in-memory context
      _model: vehicle.model,
      _partCode: template.code,
    })),
  );

  await ctx.prisma.part.createMany({
    data: rows.map(({ _model, _partCode, ...part }) => part),
  });
  ctx.parts = rows.map((r) => ({
    id: r.id, sku: r.sku, model: r._model, partCode: r._partCode,
    category: r.category, priceInr: r.unitPriceInr, safetyCritical: r.safetyCritical,
  }));
}

/**
 * 1000 inventory rows: primary stocks the whole catalogue (336), sisters stock 332 each.
 * The demo brake pad is forced to zero at the primary store but well stocked at a sister store,
 * which is what makes the "parts delay" demo produce a real transfer alternative.
 */
async function seedInventory(ctx: SeedContext): Promise<void> {
  const demoSku = 'TOY-INN-BRKPAD';
  const lowStockSkus = new Set(
    shuffle(ctx.parts.filter((p) => p.sku !== demoSku)).slice(0, LOW_STOCK_ITEMS_AT_PRIMARY).map((p) => p.sku),
  );

  const primaryRows = ctx.parts.map((part) => {
    const isDemoPart = part.sku === demoSku;
    const low = isDemoPart || lowStockSkus.has(part.sku);
    return {
      id: newId(), dealershipId: ctx.primaryDealershipId, partId: part.id,
      reorderLevel: 3, quantity: low ? int(0, 2) * (isDemoPart ? 0 : 1) : int(5, 24),
    };
  });

  const demoPart = ctx.parts.find((p) => p.sku === demoSku)!;
  const sisterRows = ctx.sisterDealershipIds.flatMap((dealershipId, index) => {
    const others = shuffle(ctx.parts.filter((p) => p.sku !== demoSku));
    // The first sister always carries the demo part; the second may not.
    const stocked = index === 0
      ? [demoPart, ...others.slice(0, ctx.parts.length - 5)]
      : others.slice(0, ctx.parts.length - 4);
    return stocked.map((part) => ({
      id: newId(), dealershipId, partId: part.id, reorderLevel: 3,
      quantity: part.sku === demoSku ? int(6, 9) : int(2, 18),
    }));
  });

  for (const batch of chunk([...primaryRows, ...sisterRows])) {
    await ctx.prisma.inventoryItem.createMany({ data: batch });
  }
}

export async function seedParts(ctx: SeedContext): Promise<void> {
  await seedSuppliers(ctx);
  await seedPartsCatalogue(ctx);
  await seedInventory(ctx);
}
