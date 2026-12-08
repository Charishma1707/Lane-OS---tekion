/**
 * Website and service content: bookable services (with prices), FAQs and sample testimonials.
 * Unlike the rest of the seed this is an upsert and is never wiped, so translations stored in the database survive a reseed.
 */
import type { PrismaClient } from '@prisma/client';
import { SERVICES, SKILLS } from './catalog';

const COPY: Record<string, { description: string; category: string; from: number }> = {
  'Brake Pad Replacement': { description: 'New brake pads fitted and tested, with discs and fluid checked, so you stop safely every time.', category: 'Brakes', from: 3300 },
  'Battery Replacement': { description: 'Battery load-tested, replaced if needed, and the charging system checked.', category: 'Electrical', from: 6500 },
  'AC Repair': { description: 'Gas refill, leak check and cooling performance test to bring back cold air.', category: 'Comfort', from: 2600 },
  'Periodic Service': { description: 'Engine oil and filter change with a multi-point inspection, on schedule.', category: 'Maintenance', from: 2700 },
  'Clutch Replacement': { description: 'Clutch set replaced and road tested for smooth, confident gear changes.', category: 'Transmission', from: 10000 },
  'Suspension Repair': { description: 'Worn bushes and mounts replaced to remove knocks and restore a steady ride.', category: 'Suspension', from: 2700 },
  'Wheel Alignment': { description: 'Computerised alignment with a before-and-after report for straight steering and even tyre wear.', category: 'Tyres and wheels', from: 1300 },
  'Alternator Replacement': { description: 'Charging fault diagnosed and the alternator replaced, with battery and belt checked.', category: 'Electrical', from: 11300 },
  'Cooling System Repair': { description: 'Leaks found and fixed: hoses, clamps and radiator, then pressure tested.', category: 'Engine', from: 2400 },
  'Engine Tune-up': { description: 'Spark plugs and ignition checked, with a diagnostic scan for smooth idle and better mileage.', category: 'Engine', from: 1800 },
  'Lighting Repair': { description: 'Headlights, indicators and relays repaired so you can see and be seen.', category: 'Electrical', from: 1100 },
  'General Service': { description: 'Full inspection and fluids before a long trip or once a year, with a clear report.', category: 'Maintenance', from: 1900 },
};

const FAQS = [
  ['How do I book a service?', 'Create a free account, add your vehicle, describe the problem and pick a time. It takes about two minutes.'],
  ['Can I use LaneOS in my own language?', 'Yes. LaneOS works in 11 Indian languages. You can speak or type, and the assistant answers in your language, including by voice.'],
  ['How accurate is the diagnosis?', 'It gives you the most likely cause and a confidence level. Anything safety-critical, like brakes, is always confirmed by a technician and approved by the service team before work starts.'],
  ['How do I know my repair is on track?', 'Your tracking page shows each stage with photos from the technician, an estimated completion time, and the reason if timings change.'],
  ['Where can I find my invoices and past services?', 'Everything is saved in your account under Invoices and Service history, and you can download reports any time.'],
  ['Is my data safe?', 'Your information is kept private, protected with encryption in transit, and only visible to you and the service team handling your vehicle.'],
];

const TESTIMONIALS = [
  ['I described the brake noise in Hindi on my phone and had a confirmed slot in minutes. No calls, no waiting on hold.', 'Sample customer', 'Hatchback owner, Pune'],
  ['The live updates are what I like most. I could see exactly when the car moved to quality check and when it was ready.', 'Sample customer', 'SUV owner, Pune'],
  ['Prices were clear before the work started and the invoice matched. That is rare in this business.', 'Sample customer', 'Sedan owner, Nashik'],
];

export async function seedContent(prisma: PrismaClient): Promise<void> {
  for (const [index, svc] of SERVICES.entries()) {
    const copy = COPY[svc.serviceType];
    const code = svc.serviceType.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const data = {
      name: svc.serviceType, description: copy.description, category: copy.category, fault: svc.fault, skill: svc.skill,
      bayKind: svc.bayKind, partCode: svc.partCode, severity: svc.severity, durationMin: svc.minutes, laborInr: svc.laborInr,
      priceFromInr: copy.from, safetyCritical: svc.severity === 'HIGH' && ['BRAKES', 'SUSPENSION'].includes(svc.skill), sortOrder: index,
    };
    // Update business fields, but leave translations and the admin's active flag alone.
    await prisma.serviceType.upsert({ where: { code }, update: { ...data }, create: { code, ...data } });
  }
  // Skills a technician can hold (admins manage this list; translations are filled in by the translation script).
  const SKILL_NAMES: Record<string, string> = { BRAKES: 'Brakes', ELECTRICAL: 'Electrical', AC: 'Air conditioning', GENERAL: 'General service', TRANSMISSION: 'Transmission and clutch', SUSPENSION: 'Suspension', ALIGNMENT: 'Wheel alignment', ENGINE: 'Engine' };
  for (const [index, code] of SKILLS.entries()) {
    await prisma.skill.upsert({ where: { code }, update: { sortOrder: index }, create: { code, name: SKILL_NAMES[code] ?? code, sortOrder: index } });
  }
  if ((await prisma.faq.count()) === 0) {
    await prisma.faq.createMany({ data: FAQS.map(([question, answer], sortOrder) => ({ question, answer, sortOrder })) });
  }
  if ((await prisma.testimonial.count()) === 0) {
    await prisma.testimonial.createMany({ data: TESTIMONIALS.map(([quote, authorName, authorRole], sortOrder) => ({ quote, authorName, authorRole, sortOrder })) });
  }
  await seedMaintenanceRules(prisma);
}

const COMBUSTION = ['PETROL', 'DIESEL', 'CNG', 'HYBRID'];
/** When each service falls due, from the maintenance schedule in the knowledge base (rag/knowledge/schedules). */
const RULES: { service: string; trigger: 'INTERVAL' | 'WARRANTY_END'; everyKm?: number; everyMonths?: number; fuelTypes: string[]; leadDays: number }[] = [
  { service: 'Periodic Service', trigger: 'INTERVAL', everyKm: 10000, everyMonths: 12, fuelTypes: COMBUSTION, leadDays: 21 },
  { service: 'Wheel Alignment', trigger: 'INTERVAL', everyKm: 20000, everyMonths: 24, fuelTypes: [], leadDays: 14 },
  { service: 'Engine Tune-up', trigger: 'INTERVAL', everyKm: 30000, fuelTypes: ['PETROL', 'CNG', 'HYBRID'], leadDays: 14 },
  { service: 'Battery Replacement', trigger: 'INTERVAL', everyKm: 40000, everyMonths: 36, fuelTypes: COMBUSTION, leadDays: 14 },
  { service: 'General Service', trigger: 'WARRANTY_END', fuelTypes: [], leadDays: 45 },
];

/** Safe to run any time: only adds or updates the rules, never touches services or reminders. */
export async function seedMaintenanceRules(prisma: PrismaClient): Promise<void> {
  for (const [sortOrder, rule] of RULES.entries()) {
    const service = await prisma.serviceType.findFirst({ where: { name: rule.service } });
    if (!service) continue;
    const data = { everyKm: rule.everyKm ?? null, everyMonths: rule.everyMonths ?? null, fuelTypes: rule.fuelTypes, leadDays: rule.leadDays, sortOrder };
    await prisma.maintenanceRule.upsert({
      where: { serviceTypeId_trigger: { serviceTypeId: service.id, trigger: rule.trigger } },
      update: data, create: { serviceTypeId: service.id, trigger: rule.trigger, ...data },
    });
  }
}
