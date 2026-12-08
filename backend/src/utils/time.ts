/** Dealership days run on India time, so "today" must be computed in IST, not server UTC. */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Start and end (UTC instants) of the India calendar day containing `date`. */
export function istDayRange(date: Date = new Date()): { start: Date; end: Date } {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const startUtc = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - IST_OFFSET_MS;
  return { start: new Date(startUtc), end: new Date(startUtc + 24 * 60 * 60 * 1000) };
}

/** The India day a moment falls on, as YYYY-MM-DD. */
export const istDateKey = (date: Date): string => new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/** The whole of a YYYY-MM month in India time. */
export function istMonthRange(month: string): { start: Date; end: Date } {
  const [year, number] = month.split('-').map(Number);
  return { start: new Date(Date.UTC(year, number - 1, 1) - IST_OFFSET_MS), end: new Date(Date.UTC(year, number, 1) - IST_OFFSET_MS) };
}

/** A new date `minutes` later. */
export const addMinutes = (date: Date, minutes: number): Date => new Date(date.getTime() + minutes * 60_000);
