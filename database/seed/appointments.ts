/**
 * Plans and inserts ~500 appointments:
 *   - today: 48 (14 in progress, 21 confirmed, 7 delayed, 6 pending) incl. the demo brake job
 *   - last 30 days: 400 (completed/cancelled)
 *   - next 7 days: 52 (confirmed/pending)
 * Planning is done in memory first so diagnoses can be created before the appointments that reference them.
 */
import { AppointmentSource, AppointmentStatus, BayStatus } from '@prisma/client';
import { SERVICES, type ServiceDefinition } from './catalog';
import { addMinutes, chance, chunk, int, istDate, newId, pick, shuffle } from './helpers';
import { DayPlanner } from './planner';
import { BAY_COUNT, BAY_TO_TECH_INDEX } from './resources';
import type { SeedAppointment, SeedContext } from './types';

export interface AppointmentSpec extends SeedAppointment {
  service: ServiceDefinition;
  source: AppointmentSource;
  diagnosisId: string | null;
  wantsDiagnosis: boolean;
}

const TODAY_STATUS_PLAN: [AppointmentStatus, number][] = [
  [AppointmentStatus.IN_PROGRESS, 14],
  [AppointmentStatus.CONFIRMED, 21], // includes the demo appointment
  [AppointmentStatus.DELAYED, 7],
  [AppointmentStatus.PENDING, 6],
];
const SPARE_BAYS = [4, 15]; // Bay 5 and Bay 16 keep free capacity for the replan demo
const DEMO_BAY_INDEX = 2; // Bay 3
const DEMO_SERVICE = SERVICES[0]; // Brake Pad Wear
const SHORT_SERVICES = SERVICES.filter((s) => s.minutes <= 150);

const techIdForBay = (ctx: SeedContext, bayIndex: number): string =>
  ctx.technicians[BAY_TO_TECH_INDEX[bayIndex]].id;

/** Bays whose paired technician has the skill and whose kind can host the service (a GENERAL job fits any bay). */
function allowedBaysFor(ctx: SeedContext, service: ServiceDefinition): number[] {
  return Array.from({ length: BAY_COUNT }, (_, bay) => bay).filter((bay) => {
    const tech = ctx.technicians[BAY_TO_TECH_INDEX[bay]];
    const bayFits = service.bayKind === 'GENERAL' || [service.bayKind, 'GENERAL'].includes(ctx.bays[bay].kind);
    return tech.skills.includes(service.skill) && bayFits;
  });
}

/**
 * Picks a service and slot together so every placed job is something its technician and bay can really do.
 * Falls back through shuffled candidates; a GENERAL service always fits somewhere, so this only fails on a full day.
 */
function placeService(ctx: SeedContext, planner: DayPlanner, candidates: ServiceDefinition[], forcedBay?: number, jitter = 0) {
  for (const service of shuffle(candidates)) {
    const allowed = allowedBaysFor(ctx, service).filter((bay) => forcedBay === undefined || bay === forcedBay);
    const slot = planner.place(service.minutes, allowed, jitter);
    if (slot) return { service, slot };
  }
  return null;
}

function buildSpec(
  overrides: Partial<AppointmentSpec> & Pick<AppointmentSpec, 'status' | 'service' | 'slotStart' | 'slotEnd'>,
  vehicle: { id: string; customerId: string },
): AppointmentSpec {
  return {
    id: newId(),
    customerId: vehicle.customerId,
    vehicleId: vehicle.id,
    serviceType: overrides.service.serviceType,
    fault: overrides.service.fault,
    technicianId: null,
    bayId: null,
    isToday: false,
    isDemo: false,
    source: AppointmentSource.ONLINE,
    diagnosisId: null,
    wantsDiagnosis: false,
    ...overrides,
  };
}

function planDemoAppointment(ctx: SeedContext): AppointmentSpec {
  const start = istDate(0, 11, 30);
  return buildSpec(
    {
      status: AppointmentStatus.CONFIRMED,
      service: DEMO_SERVICE,
      slotStart: start,
      slotEnd: addMinutes(start, DEMO_SERVICE.minutes),
      technicianId: ctx.technicians[0].id, // Ramesh = "Tech A"
      bayId: ctx.bays[DEMO_BAY_INDEX].id, // Bay 3
      isToday: true,
      isDemo: true,
      wantsDiagnosis: true,
    },
    ctx.vehicles[0],
  );
}

function planToday(ctx: SeedContext, vehiclePool: { id: string; customerId: string }[]): AppointmentSpec[] {
  const demo = planDemoAppointment(ctx);
  const planner = new DayPlanner(0, BAY_COUNT, new Map(SPARE_BAYS.map((b) => [b, 1])), [
    { bayIndex: DEMO_BAY_INDEX, start: demo.slotStart, end: demo.slotEnd },
  ]);
  const specs: AppointmentSpec[] = [demo];
  const statuses = TODAY_STATUS_PLAN.flatMap(([status, n]) => Array(n).fill(status) as AppointmentStatus[]);
  statuses.splice(statuses.indexOf(AppointmentStatus.CONFIRMED), 1); // demo already counts as one confirmed

  const inProgressBays = Array.from({ length: BAY_COUNT }, (_, i) => i).filter((i) => !SPARE_BAYS.includes(i));
  let inProgressIndex = 0;

  for (const status of statuses) {
    const vehicle = vehiclePool.pop()!;
    const isPending = status === AppointmentStatus.PENDING;
    const forcedBay = status === AppointmentStatus.IN_PROGRESS ? inProgressBays[inProgressIndex++] : undefined;
    // Bay 3 must finish its first job before the 11:30 demo reservation.
    const choices = forcedBay === DEMO_BAY_INDEX ? SHORT_SERVICES.filter((s) => s.minutes <= 100) : SHORT_SERVICES;

    if (isPending) {
      const service = pick(choices);
      const start = istDate(0, int(13, 16), pick([0, 30]));
      specs.push(buildSpec({ status, service, slotStart: start, slotEnd: addMinutes(start, service.minutes), isToday: true, wantsDiagnosis: true }, vehicle));
      continue;
    }

    const placed = placeService(ctx, planner, choices, forcedBay);
    if (!placed) continue; // day full: skip rather than create an overlapping job
    const { service, slot } = placed;
    specs.push(buildSpec({
      status, service, slotStart: slot.start, slotEnd: slot.end, isToday: true, wantsDiagnosis: true,
      bayId: ctx.bays[slot.bayIndex].id, technicianId: techIdForBay(ctx, slot.bayIndex),
    }, vehicle));
  }

  markWalkIns(specs);
  return specs;
}

/** Five walk-ins today: three still pending, two already confirmed. */
function markWalkIns(specs: AppointmentSpec[]): void {
  const pending = specs.filter((s) => s.status === AppointmentStatus.PENDING).slice(0, 3);
  const confirmed = specs.filter((s) => s.status === AppointmentStatus.CONFIRMED && !s.isDemo).slice(0, 2);
  [...pending, ...confirmed].forEach((s) => { s.source = AppointmentSource.WALK_IN; });
}

function planDay(
  ctx: SeedContext,
  dayOffset: number,
  count: number,
  vehicles: { id: string; customerId: string }[],
  pickStatus: () => AppointmentStatus,
): AppointmentSpec[] {
  const planner = new DayPlanner(dayOffset, BAY_COUNT);
  const specs: AppointmentSpec[] = [];

  for (let i = 0; i < count; i++) {
    const vehicle = pick(vehicles);
    const status = pickStatus();
    const needsSlot = status !== AppointmentStatus.CANCELLED && status !== AppointmentStatus.PENDING;

    if (!needsSlot) {
      const service = pick(SERVICES);
      const start = istDate(dayOffset, int(9, 16), pick([0, 30]));
      specs.push(buildSpec({ status, service, slotStart: start, slotEnd: addMinutes(start, service.minutes), wantsDiagnosis: chance(0.3) }, vehicle));
      continue;
    }
    // Any service first; shorter ones if the day is nearly full, so a long clutch job never overflows it.
    const placed = placeService(ctx, planner, SERVICES, undefined, int(0, 10)) ?? placeService(ctx, planner, SHORT_SERVICES);
    if (!placed) continue;
    const { service, slot } = placed;
    specs.push(buildSpec({
      status, service, slotStart: slot.start, slotEnd: slot.end, wantsDiagnosis: chance(0.3),
      bayId: ctx.bays[slot.bayIndex].id, technicianId: techIdForBay(ctx, slot.bayIndex),
    }, vehicle));
  }
  return specs;
}

export function planAppointments(ctx: SeedContext): AppointmentSpec[] {
  const demoVehicle = ctx.vehicles[0].id;
  const others = ctx.vehicles.filter((v) => v.id !== demoVehicle);
  const specs: AppointmentSpec[] = [...planToday(ctx, shuffle(others))];

  for (let day = 1; day <= 30; day++) {
    const count = 13 + (day <= 10 ? 1 : 0);
    specs.push(...planDay(ctx, -day, count, others, () => (chance(0.03) ? AppointmentStatus.CANCELLED : AppointmentStatus.COMPLETED)));
  }
  for (let day = 1; day <= 7; day++) {
    const count = 7 + (day <= 3 ? 1 : 0);
    specs.push(...planDay(ctx, day, count, others, () => (chance(0.65) ? AppointmentStatus.CONFIRMED : AppointmentStatus.PENDING)));
  }
  return specs;
}

export async function persistAppointments(ctx: SeedContext, specs: AppointmentSpec[]): Promise<void> {
  const rows = specs.map((s) => ({
    id: s.id,
    dealershipId: ctx.primaryDealershipId,
    customerId: s.customerId,
    vehicleId: s.vehicleId,
    diagnosisId: s.diagnosisId,
    technicianId: s.technicianId,
    bayId: s.bayId,
    source: s.source,
    status: s.status,
    serviceType: s.serviceType,
    slotStart: s.slotStart,
    slotEnd: s.slotEnd,
    eta: s.technicianId ? s.slotEnd : null,
    etaExplanation: s.technicianId
      ? { source: 'initial-booking', summary: 'Estimated from service duration and assigned bay slot.' }
      : undefined,
    partsReadyAt: addMinutes(s.slotStart, -60),
    createdAt: addMinutes(s.slotStart, -int(1, 4) * 24 * 60),
  }));

  for (const batch of chunk(rows)) await ctx.prisma.appointment.createMany({ data: batch });
  ctx.appointments = specs.map(({ service: _service, source: _source, diagnosisId: _d, wantsDiagnosis: _w, ...rest }) => rest);

  const occupiedBayIds = specs
    .filter((s) => s.status === AppointmentStatus.IN_PROGRESS && s.bayId)
    .map((s) => s.bayId as string);
  await ctx.prisma.serviceBay.updateMany({ where: { id: { in: occupiedBayIds } }, data: { status: BayStatus.OCCUPIED } });
}
