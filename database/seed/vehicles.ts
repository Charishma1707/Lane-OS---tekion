/** 250 vehicles spread over the customers; the demo customer owns an Innova Crysta. */
import { VEHICLE_MODELS } from './catalog';
import { chunk, faker, int, newId, pick } from './helpers';
import type { SeedContext } from './types';

const VEHICLE_COUNT = 250;
const RTO_CODES = ['MH12', 'MH14', 'MH15', 'MH09', 'MH04', 'MH20'];

function uniqueRegistration(used: Set<string>): string {
  let plate = '';
  do {
    const letters = faker.string.alpha({ length: 2, casing: 'upper' });
    plate = `${pick(RTO_CODES)}${letters}${int(1000, 9999)}`;
  } while (used.has(plate));
  used.add(plate);
  return plate;
}

export async function seedVehicles(ctx: SeedContext): Promise<void> {
  const usedPlates = new Set<string>();
  const now = new Date();

  const rows = Array.from({ length: VEHICLE_COUNT }, (_, index) => {
    const isDemoVehicle = index === 0;
    const modelDef = isDemoVehicle
      ? VEHICLE_MODELS.find((m) => m.model === 'Innova Crysta')!
      : index === 1 ? VEHICLE_MODELS.find((m) => m.model === 'City')! : pick(VEHICLE_MODELS);
    // First two vehicles belong to the demo customer, the rest are spread round-robin.
    const owner = index < 2 ? ctx.customers[0] : ctx.customers[(index - 2) % ctx.customers.length];
    const year = int(2017, 2025);
    const warrantyExpires = new Date(now);
    warrantyExpires.setFullYear(year + 3, now.getMonth(), now.getDate());
    // Demo vehicle: warranty expires in 6 months, matching the customer view mock-up.
    if (isDemoVehicle) {
      warrantyExpires.setTime(now.getTime() + 183 * 24 * 3600 * 1000);
    }
    return {
      id: newId(),
      customerId: owner.id,
      registrationNo: isDemoVehicle ? 'MH12AB4821' : uniqueRegistration(usedPlates),
      vin: `MA${faker.string.alphanumeric({ length: 15, casing: 'upper' })}`,
      make: modelDef.make,
      model: modelDef.model,
      year: isDemoVehicle ? 2024 : year,
      odometerKm: isDemoVehicle ? 18450 : int(4000, 140000),
      warrantyExpires,
    };
  });
  usedPlates.add('MH12AB4821');

  for (const batch of chunk(rows)) await ctx.prisma.vehicle.createMany({ data: batch });
  ctx.vehicles = rows.map(({ id, customerId, make, model }) => ({ id, customerId, make, model }));
}
