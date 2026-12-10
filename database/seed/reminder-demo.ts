/**
 * Four demo customers whose cars are due for a service today, so "Run now" on Revenue opportunities sends real emails:
 * `npm run db:seed:reminder-demo` from /backend.
 *
 * Each customer's email is a +tagged copy of REMINDER_DEMO_INBOX (for example you+ravi@gmail.com), so every reminder
 * lands in one inbox you can open during the demo. Set it in backend/.env; it is never stored in the code.
 *
 * Safe to run again: it resets the four cars (reading taken today, history, warranty) and clears their reminders,
 * so the next run sends again. Nothing else in the database is touched.
 *
 * Why each car is due (rules from the seed: oil every 10,000 km or 12 months, alignment every 20,000 km,
 * tune-up every 30,000 km on petrol, warranty check 45 days before the warranty ends):
 *  - Ravi:   petrol, 29,850 km, about 8 days from 30,000 km      -> periodic service + tune-up (by km)
 *  - Anjali: CNG, last oil change 13 months ago                   -> periodic service, overdue by time (message in Hindi)
 *  - Farhan: petrol, warranty ends in 30 days, no recent check    -> warranty check
 *  - Meera:  diesel, 59,700 km, about 6 days from 60,000 km       -> periodic service + wheel alignment (by km)
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';

const prisma = new PrismaClient();
const DAY_MS = 86_400_000;

function id(name: string): string {
  const h = createHash('sha1').update(`laneos-reminder-demo:${name}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

interface DemoCar {
  key: string; name: string; language: string; city: string;
  plate: string; vin: string; make: string; model: string; variant: string; fuelType: string; transmission: string;
  year: number; odometerKm: number; warrantyInDays?: number;
  history?: { fault: string; summary: string; costInr: number; daysAgo: number }[];
}

const CARS: DemoCar[] = [
  { key: 'ravi', name: 'Ravi Deshmukh', language: 'en', city: 'Pune', plate: 'MH12RD3021', vin: 'MALC381CLNM300021',
    make: 'Hyundai', model: 'Creta', variant: 'SX 1.5', fuelType: 'PETROL', transmission: 'MANUAL', year: 2022, odometerKm: 29850 },
  { key: 'anjali', name: 'Anjali Mehta', language: 'hi', city: 'Pune', plate: 'MH14AM7740', vin: 'MA3EJKD1S00774021',
    make: 'Maruti Suzuki', model: 'Dzire', variant: 'VXI CNG', fuelType: 'CNG', transmission: 'MANUAL', year: 2021, odometerKm: 41200,
    history: [{ fault: 'Engine Oil Due', summary: 'Periodic service: engine oil and oil filter changed', costInr: 4200, daysAgo: 395 }] },
  { key: 'farhan', name: 'Farhan Shaikh', language: 'en', city: 'Pune', plate: 'MH12FS5512', vin: 'MBJB29BT400551221',
    make: 'Toyota', model: 'Glanza', variant: 'V', fuelType: 'PETROL', transmission: 'AMT', year: 2024, odometerKm: 18200, warrantyInDays: 30 },
  { key: 'meera', name: 'Meera Iyer', language: 'en', city: 'Pune', plate: 'MH12MI6090', vin: 'MAT627045PKA60902',
    make: 'Tata', model: 'Nexon', variant: 'XZ+ Diesel', fuelType: 'DIESEL', transmission: 'MANUAL', year: 2023, odometerKm: 59700 },
];

function tagged(inbox: string, tag: string): string {
  const [local, domain] = inbox.split('@');
  return `${local.split('+')[0]}+${tag}@${domain}`;
}

async function main() {
  const inbox = (process.env.REMINDER_DEMO_INBOX ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(inbox)) {
    console.error('Set REMINDER_DEMO_INBOX in backend/.env to the inbox that should receive the demo reminders, then run again.');
    process.exitCode = 1;
    return;
  }
  const dealership = await prisma.dealership.findFirst({ orderBy: { name: 'asc' }, where: { name: { contains: 'Pune' } } });
  const passwordHash = await bcrypt.hash(randomBytes(18).toString('base64url'), 10); // these customers never sign in
  const now = Date.now();

  for (const car of CARS) {
    const userId = id(`user:${car.key}`);
    const customerId = id(`customer:${car.key}`);
    const vehicleId = id(`vehicle:${car.key}`);
    const email = tagged(inbox, car.key);

    await prisma.user.upsert({
      where: { id: userId },
      create: { id: userId, email, passwordHash, name: car.name, role: 'CUSTOMER', status: 'ACTIVE', language: car.language, emailVerifiedAt: new Date(), dealershipId: dealership?.id },
      update: { email, name: car.name, status: 'ACTIVE', language: car.language },
    });
    await prisma.customer.upsert({ where: { id: customerId }, create: { id: customerId, userId, city: car.city }, update: { city: car.city } });

    const fields = {
      registrationNo: car.plate, vin: car.vin, make: car.make, model: car.model, variant: car.variant, fuelType: car.fuelType,
      transmission: car.transmission, year: car.year, odometerKm: car.odometerKm,
      warrantyExpires: car.warrantyInDays ? new Date(now + car.warrantyInDays * DAY_MS) : null,
      createdAt: new Date(now), // the odometer was read today
    };
    await prisma.vehicle.upsert({ where: { id: vehicleId }, create: { id: vehicleId, customerId, ...fields }, update: fields });

    await prisma.serviceReminder.deleteMany({ where: { vehicleId } });
    await prisma.repairHistory.deleteMany({ where: { vehicleId } });
    for (const [i, h] of (car.history ?? []).entries()) {
      await prisma.repairHistory.create({
        data: { id: id(`history:${car.key}:${i}`), vehicleId, fault: h.fault, summary: h.summary, costInr: h.costInr, performedAt: new Date(now - h.daysAgo * DAY_MS) },
      });
    }
    console.log(`${car.name.padEnd(14)} ${car.make} ${car.model} (${car.plate}) -> ${email}`);
  }
  console.log('Ready. Open Revenue opportunities as an admin and press Run now: these four customers get their reminder emails.');
}

main().finally(() => prisma.$disconnect());
