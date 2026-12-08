import { z } from 'zod';

/** An empty body approves the job as it is; any field given is a correction. */
export const reviewSchema = z.object({
  fault: z.string().trim().min(2).max(120).optional(),
  parts: z.array(z.object({ partId: z.string().min(1), quantity: z.coerce.number().int().min(1).max(20) })).max(10).optional(),
  minutes: z.coerce.number().int().min(15).max(480).optional(),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  note: z.string().trim().max(400).optional(),
});

/** Accept the change as shown, or name another day. */
export const reviewDecisionSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a day').optional(),
});
