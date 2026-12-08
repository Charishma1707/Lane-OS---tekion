/** Technicians and service bays for the primary dealership. */
import { BayStatus, TechnicianStatus } from '@prisma/client';
import { SKILLS } from './catalog';
import { DEMO_ACCOUNTS } from './people';
import { faker, indianPhone, int, newId, shuffle } from './helpers';
import type { SeedContext } from './types';

export const BAY_COUNT = 16;
const TECHNICIAN_COUNT = 20;

/**
 * Index of the technician who normally works each bay (bay 3 -> Ramesh, the demo "Tech A").
 * Techs 1 (Suresh = demo "Tech B") and 2 are deliberately left unpaired as spare capacity,
 * and the last two are on leave / off shift. This guarantees the replan has somewhere to go.
 */
export const BAY_TO_TECH_INDEX = [3, 4, 0, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];

const BAY_KINDS = ['GENERAL', 'GENERAL', 'BRAKES', 'GENERAL', 'BRAKES', 'ELECTRICAL', 'ELECTRICAL', 'ALIGNMENT',
  'GENERAL', 'GENERAL', 'GENERAL', 'GENERAL', 'ELECTRICAL', 'GENERAL', 'GENERAL', 'GENERAL'];

async function seedTechnicians(ctx: SeedContext): Promise<void> {
  const fixed: { name: string; skills: string[] }[] = [
    { name: 'Ramesh Patil', skills: ['BRAKES', 'GENERAL'] }, // demo "Tech A"
    { name: 'Suresh Kulkarni', skills: ['BRAKES', 'SUSPENSION', 'GENERAL'] }, // demo "Tech B"
  ];

  const rows = Array.from({ length: TECHNICIAN_COUNT }, (_, index) => {
    const preset = fixed[index];
    const skills = preset?.skills ?? ['GENERAL', ...shuffle(SKILLS).slice(0, int(1, 2))];
    const status = index === TECHNICIAN_COUNT - 2 ? TechnicianStatus.ON_LEAVE : TechnicianStatus.ON_SHIFT;
    return {
      id: newId(),
      dealershipId: ctx.primaryDealershipId,
      name: preset?.name ?? faker.person.fullName(),
      skills: [...new Set(skills)],
      languages: preset ? ['en', 'hi', 'mr'] : ['en', ...shuffle(['hi', 'mr', 'ta', 'te', 'kn', 'gu']).slice(0, int(0, 2))],
      specializations: preset ? ['Brake system diagnostics', 'ABS and disc brake overhaul'] : [],
      certifications: preset ? [{ name: 'Certified Brake Technician', issuer: 'Automotive Skills Council', year: 2019 }] : [],
      experienceYears: preset ? 12 : int(2, 15),
      status,
      utilization: Number((0.62 + Math.random() * 0.3).toFixed(2)),
    };
  });

  await ctx.prisma.technician.createMany({ data: rows });
  ctx.technicians = rows.map(({ id, name, skills }) => ({ id, name, skills }));
}

/** Gives the two demo technicians (and a few more) real logins, so the technician portal can be tried straight away. */
async function seedTechnicianLogins(ctx: SeedContext): Promise<void> {
  const logins = [
    { index: 0, email: DEMO_ACCOUNTS.technician },
    { index: 1, email: DEMO_ACCOUNTS.technician2 },
    { index: 2, email: 'technician3@laneos.dev' },
  ];
  for (const { index, email } of logins) {
    const tech = ctx.technicians[index];
    const userId = newId();
    await ctx.prisma.user.create({
      data: {
        id: userId, email, name: tech.name, passwordHash: ctx.passwordHash, phone: indianPhone(), role: 'TECHNICIAN',
        dealershipId: ctx.primaryDealershipId, emailVerifiedAt: new Date(),
      },
    });
    await ctx.prisma.technician.update({ where: { id: tech.id }, data: { userId } });
  }
}

async function seedBays(ctx: SeedContext): Promise<void> {
  const rows = Array.from({ length: BAY_COUNT }, (_, index) => ({
    id: newId(),
    dealershipId: ctx.primaryDealershipId,
    code: `Bay ${index + 1}`,
    kind: BAY_KINDS[index],
    status: BayStatus.FREE, // updated by the appointment seeder once jobs are placed
  }));
  await ctx.prisma.serviceBay.createMany({ data: rows });
  ctx.bays = rows.map(({ id, code, kind }) => ({ id, code, kind }));
}

export async function seedResources(ctx: SeedContext): Promise<void> {
  await seedTechnicians(ctx);
  await seedTechnicianLogins(ctx);
  await seedBays(ctx);
}
