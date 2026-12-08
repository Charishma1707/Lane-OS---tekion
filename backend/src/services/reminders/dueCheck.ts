/**
 * Decides whether one service is due for one car. Plain arithmetic, no AI: the same inputs always give the same answer.
 *
 * Distance is estimated: the car's odometer reading spread over its age gives km per day, and that rate carries the
 * reading forward to today and back to the last service. Time comes from the last service date.
 * With no record of the service, only the next mileage mark after the reading is used: we never claim it is overdue by time.
 */
const DAY_MS = 86_400_000;
const MONTH_DAYS = 30.44;
const MIN_KM_PER_DAY = 10; // about 300 km a month
const MAX_KM_PER_DAY = 100; // about 3,000 km a month
const WARRANTY_DONE_DAYS = 30; // a service this long before the warranty window already counts as the check

export interface RuleInput {
  trigger: 'INTERVAL' | 'WARRANTY_END';
  everyKm: number | null;
  everyMonths: number | null;
  fuelTypes: string[];
  leadDays: number;
}

export interface CarInput {
  odometerKm: number;
  year: number;
  fuelType: string | null;
  warrantyExpires: Date | null;
  readingAt: Date; // when the odometer was read
}

export type DueReason = { kind: 'TIME'; months: number } | { kind: 'KM'; km: number; dueKm: number } | { kind: 'WARRANTY'; date: string };

export interface Due {
  dueDate: Date;
  dueKm: number | null;
  overdue: boolean;
  reason: DueReason;
}

/** Average distance a day, kept within normal driving. */
export function kmPerDay(car: Pick<CarInput, 'odometerKm' | 'year' | 'readingAt'>): number {
  const born = Date.UTC(car.year, 6, 1); // mid-year: the month of manufacture is not stored
  const days = Math.max(30, (car.readingAt.getTime() - born) / DAY_MS);
  return Math.min(MAX_KM_PER_DAY, Math.max(MIN_KM_PER_DAY, car.odometerKm / days));
}

function addMonths(date: Date, months: number): Date {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

const istDay = (date: Date) => new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 10);

/** Whether `rule` is due on `car` within its lead time, and why; null when it is not due or does not apply. */
export function checkDue(rule: RuleInput, car: CarInput, lastDone: Date | null, now: Date): Due | null {
  if (rule.fuelTypes.length && !rule.fuelTypes.includes((car.fuelType ?? '').toUpperCase())) return null;
  const horizon = now.getTime() + rule.leadDays * DAY_MS;

  if (rule.trigger === 'WARRANTY_END') {
    const ends = car.warrantyExpires;
    if (!ends || ends.getTime() < now.getTime() || ends.getTime() > horizon) return null;
    if (lastDone && lastDone.getTime() >= ends.getTime() - (rule.leadDays + WARRANTY_DONE_DAYS) * DAY_MS) return null;
    return { dueDate: ends, dueKm: null, overdue: false, reason: { kind: 'WARRANTY', date: istDay(ends) } };
  }

  const rate = kmPerDay(car);
  const kmNow = car.odometerKm + rate * Math.max(0, (now.getTime() - car.readingAt.getTime()) / DAY_MS);
  const options: Due[] = [];
  if (rule.everyMonths && lastDone) {
    const dueDate = addMonths(lastDone, rule.everyMonths);
    const months = Math.floor((now.getTime() - lastDone.getTime()) / DAY_MS / MONTH_DAYS);
    options.push({ dueDate, dueKm: null, overdue: false, reason: { kind: 'TIME', months } });
  }
  if (rule.everyKm) {
    const kmAtLast = lastDone ? Math.max(0, kmNow - rate * ((now.getTime() - lastDone.getTime()) / DAY_MS)) : null;
    const dueKm = kmAtLast !== null ? Math.round((kmAtLast + rule.everyKm) / 100) * 100 : (Math.floor(car.odometerKm / rule.everyKm) + 1) * rule.everyKm;
    const dueDate = new Date(now.getTime() + ((dueKm - kmNow) / rate) * DAY_MS);
    options.push({ dueDate, dueKm, overdue: false, reason: { kind: 'KM', km: Math.round(kmNow / 100) * 100, dueKm } });
  }
  const first = options.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0];
  if (!first || first.dueDate.getTime() > horizon) return null;
  return { ...first, overdue: first.dueDate.getTime() < now.getTime() };
}
