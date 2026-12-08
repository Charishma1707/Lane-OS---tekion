/** Month arithmetic on plain YYYY-MM and YYYY-MM-DD strings, so no time zone can move a day. */

/** The whole weeks (Sunday first) that cover a month, including the neighbouring months' days. */
export function monthGrid(month: string): string[] {
  const [year, number] = month.split('-').map(Number);
  const lead = new Date(Date.UTC(year, number - 1, 1)).getUTCDay();
  const cells = Math.ceil((lead + new Date(Date.UTC(year, number, 0)).getUTCDate()) / 7) * 7;
  return Array.from({ length: cells }, (_, index) => new Date(Date.UTC(year, number - 1, 1 - lead + index)).toISOString().slice(0, 10));
}

/** The YYYY-MM month `delta` months before or after `month`. */
export function shiftMonth(month: string, delta: number): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7);
}
