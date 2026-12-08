import { z } from 'zod';

export const appointmentListQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), // YYYY-MM-DD in IST
  status: z.enum(['PENDING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'DELAYED']).optional(),
  source: z.enum(['ONLINE', 'WALK_IN']).optional(),
  page: z.coerce.number().optional(),
  pageSize: z.coerce.number().optional(),
});

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/); // YYYY-MM-DD in IST
const notBackwards = (v: { from?: string; until?: string }) => !v.from || !v.until || v.until >= v.from;

/** Leave has days: without them it starts today and ends the same day. */
export const technicianUpdateSchema = z.object({
  status: z.enum(['ON_SHIFT', 'ON_LEAVE']).optional(),
  skills: z.array(z.string().trim().toUpperCase()).min(1).optional(),
  from: day.optional(),
  until: day.optional(),
}).refine(notBackwards, { path: ['until'], message: 'The last day cannot be before the first' });

export const bayQuerySchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
export const calendarQuerySchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });

/** Maintenance has days, like leave. */
export const bayUpdateSchema = z.object({
  status: z.enum(['FREE', 'OCCUPIED', 'MAINTENANCE']),
  from: day.optional(),
  until: day.optional(),
}).refine(notBackwards, { path: ['until'], message: 'The last day cannot be before the first' });

export const inventoryQuerySchema = z.object({
  dealershipId: z.string().uuid().optional(),
  search: z.string().trim().max(60).optional(),
  lowStock: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().optional(),
  pageSize: z.coerce.number().optional(),
});

export const inventoryUpdateSchema = z.object({
  quantity: z.coerce.number().int().min(0).max(10_000),
});

export const approvalQuerySchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  kind: z.enum(['AI_RECOMMENDATION', 'PART_TRANSFER', 'ESCALATION']).optional(),
});

export const approvalDecisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  comment: z.string().trim().max(300).optional(),
});

export const analyticsQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(90).default(30),
});
