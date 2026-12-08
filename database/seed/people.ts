/** Dealerships, admin accounts and customers (including the demo logins). Technician logins are added in resources.ts. */
import { Role } from '@prisma/client';
import { CUSTOMER_CITIES, PRIMARY_CITY } from './catalog';
import { chunk, faker, indianPhone, newId, pick, slugEmailName } from './helpers';
import type { SeedContext } from './types';

export const CUSTOMER_COUNT = 100;

export const DEMO_ACCOUNTS = {
  admin: 'admin@laneos.dev',
  manager: 'manager@laneos.dev', // now an admin as well: the product has only Customer, Technician and Admin
  advisor: 'advisor@laneos.dev', // same
  customer: 'customer@laneos.dev',
  technician: 'technician@laneos.dev', // linked to Ramesh Patil, the brake specialist in the demo
  technician2: 'suresh@laneos.dev', // Suresh Kulkarni, the demo's spare technician
};

async function seedDealerships(ctx: SeedContext): Promise<void> {
  ctx.primaryDealershipId = newId();
  ctx.sisterDealershipIds = [newId(), newId()];
  await ctx.prisma.dealership.createMany({
    data: [
      { id: ctx.primaryDealershipId, name: 'LaneOS Motors Pune (Baner)', city: PRIMARY_CITY, isPrimary: true },
      { id: ctx.sisterDealershipIds[0], name: 'LaneOS Motors Mumbai (Andheri)', city: 'Mumbai' },
      { id: ctx.sisterDealershipIds[1], name: 'LaneOS Motors Nashik (College Road)', city: 'Nashik' },
    ],
  });
}

async function seedStaff(ctx: SeedContext): Promise<void> {
  const base = { passwordHash: ctx.passwordHash, dealershipId: ctx.primaryDealershipId, emailVerifiedAt: new Date() };
  const advisors = [
    { id: newId(), email: DEMO_ACCOUNTS.advisor, name: 'Amit Verma' },
    { id: newId(), email: 'neha.singh@laneos.dev', name: 'Neha Singh' },
    { id: newId(), email: 'kavita.joshi@laneos.dev', name: 'Kavita Joshi' },
  ];
  ctx.advisorUserIds = advisors.map((a) => a.id);

  await ctx.prisma.user.createMany({
    data: [
      { ...base, id: newId(), email: DEMO_ACCOUNTS.admin, name: 'Priya Deshmukh', role: Role.ADMIN, phone: indianPhone() },
      { ...base, id: newId(), email: DEMO_ACCOUNTS.manager, name: 'Sanjay Kulkarni', role: Role.ADMIN, phone: indianPhone() },
      ...advisors.map((a) => ({ ...base, ...a, role: Role.ADMIN, phone: indianPhone() })),
    ],
  });
}

async function seedCustomers(ctx: SeedContext): Promise<void> {
  const users = [];
  const customers = [];
  const usedEmails = new Set<string>(Object.values(DEMO_ACCOUNTS));

  for (let i = 0; i < CUSTOMER_COUNT; i++) {
    const isDemo = i === 0;
    const first = isDemo ? 'Rahul' : faker.person.firstName();
    const last = isDemo ? 'Sharma' : faker.person.lastName();
    let email = isDemo ? DEMO_ACCOUNTS.customer : `${slugEmailName(first, last)}@example.in`;
    if (usedEmails.has(email) && !isDemo) email = `${slugEmailName(first, last)}${i}@example.in`;
    usedEmails.add(email);

    const userId = newId();
    const customerId = newId();
    users.push({
      id: userId, email, passwordHash: ctx.passwordHash, name: `${first} ${last}`, phone: indianPhone(),
      role: Role.CUSTOMER, language: pick(['en', 'en', 'hi', 'mr']), emailVerifiedAt: new Date(),
    });
    customers.push({ id: customerId, userId, city: isDemo ? PRIMARY_CITY : pick(CUSTOMER_CITIES) });
    ctx.customers.push({ id: customerId, userId, email });
    if (isDemo) ctx.demoCustomerId = customerId;
  }

  for (const batch of chunk(users)) await ctx.prisma.user.createMany({ data: batch });
  for (const batch of chunk(customers)) await ctx.prisma.customer.createMany({ data: batch });
}

export async function seedPeople(ctx: SeedContext): Promise<void> {
  await seedDealerships(ctx);
  await seedStaff(ctx);
  await seedCustomers(ctx);
}
