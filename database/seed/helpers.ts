/**
 * Small deterministic helpers shared by every seed module.
 * A fixed faker seed keeps the dataset identical across runs, so demos are repeatable.
 */
import { fakerEN_IN as faker } from '@faker-js/faker';
import { randomUUID } from 'node:crypto';

faker.seed(2026);

export { faker };
export const newId = (): string => randomUUID();

export const int = (min: number, max: number): number => faker.number.int({ min, max });
export const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)];
export const chance = (probability: number): boolean => faker.number.float() < probability;
export const shuffle = <T>(items: readonly T[]): T[] => faker.helpers.shuffle([...items]);

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Builds a Date for a wall-clock time in India (IST), `dayOffset` days from today.
 * Dealership hours are IST, so storing the right UTC instant keeps the UI correct in any browser timezone.
 */
export function istDate(dayOffset: number, hour: number, minute = 0): Date {
  const istNow = new Date(Date.now() + IST_OFFSET_MS);
  const utcMs = Date.UTC(
    istNow.getUTCFullYear(),
    istNow.getUTCMonth(),
    istNow.getUTCDate() + dayOffset,
    hour,
    minute,
  );
  return new Date(utcMs - IST_OFFSET_MS);
}

export const addMinutes = (date: Date, minutes: number): Date =>
  new Date(date.getTime() + minutes * 60_000);

/** Splits large arrays so createMany stays within parameter limits on the pooler. */
/** A time that has already happened: `date`, or a little before now when `date` is still ahead. */
export const notAfterNow = (date: Date): Date => (date.getTime() < Date.now() ? date : new Date(Date.now() - 30 * 60 * 1000));

export function chunk<T>(items: T[], size = 500): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export const indianPhone = (): string => `+91 ${pick(['98', '97', '99', '90', '88', '70'])}${int(10000000, 99999999)}`;

export function slugEmailName(first: string, last: string): string {
  return `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, '');
}
