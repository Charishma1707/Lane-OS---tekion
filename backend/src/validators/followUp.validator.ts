import { z } from 'zod';

export const followUpAnswerSchema = z.object({ fine: z.boolean(), problem: z.string().trim().max(1000).optional() })
  .refine((a) => a.fine || (a.problem?.length ?? 0) >= 5, { message: 'Tell us what is wrong', path: ['problem'] });

export const followUpBookSchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

export const followUpCloseSchema = z.object({ note: z.string().trim().min(3, 'Say why it is closed').max(500) });
