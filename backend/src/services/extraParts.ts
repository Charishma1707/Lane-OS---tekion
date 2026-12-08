/** Shared rules for a part a technician found was needed during a repair. */
export const GST_RATE = 0.18;

export interface ExtraPart { status: string; approval: string | null; partName: string; quantity: number; unitPriceInr: number | null }

/** Unanswered or declined: the repair waits for the customer or the admin. A cancelled request holds nothing. */
export const holdsRepair = (p: ExtraPart) => p.status !== 'REJECTED' && (p.approval === 'PENDING' || p.approval === 'DECLINED');

/** Only what the customer said yes to is billed. */
export const billableLines = (parts: ExtraPart[]) => parts
  .filter((p) => p.approval === 'APPROVED' && p.status !== 'REJECTED' && p.unitPriceInr !== null)
  .map((p) => ({ description: `Part: ${p.quantity} x ${p.partName}`, amountInr: p.unitPriceInr! * p.quantity }));

/** Price, GST and total for a quantity; all null when the part has no list price. */
export const priceOf = (unitPriceInr: number | null, quantity: number) => {
  if (unitPriceInr === null) return { priceInr: null, gstInr: null, totalInr: null };
  const priceInr = unitPriceInr * quantity;
  const gstInr = Math.round(priceInr * GST_RATE);
  return { priceInr, gstInr, totalInr: priceInr + gstInr };
};
