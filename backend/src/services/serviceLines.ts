/** Rules shared by everything that reads the services in a visit. */

interface Line { origin: string; approval: string | null; priceInr: number }

/** Booked with the visit, or added later and accepted by the customer. */
export const counts = (line: { approval: string | null }) => line.approval === null || line.approval === 'APPROVED';

/** What the services beyond the main one add to the visit's price. */
export const extrasPrice = (lines: Line[]) => lines.filter((l) => l.origin !== 'MAIN' && counts(l)).reduce((sum, l) => sum + l.priceInr, 0);

/** Invoice lines for the extra services; the main service keeps its own line. */
export const billableServices = (lines: (Line & { name: string })[]) =>
  lines.filter((l) => l.origin !== 'MAIN' && counts(l)).map((l) => ({ description: `Service: ${l.name}`, amountInr: l.priceInr }));
