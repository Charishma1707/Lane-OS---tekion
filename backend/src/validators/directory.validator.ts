import { z } from 'zod';
import { LANGUAGES } from '../config/languages';
import { extraServicesSchema } from './workflow.validator';

export const directoryQuerySchema = z.object({ lang: z.enum(LANGUAGES).default('en') });

export const checkupSchema = z.object({
  vehicleId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  problem: z.string().trim().min(5, 'Tell the technician what is wrong').max(1000),
  extraServices: extraServicesSchema.optional(),
});

export const ratingSchema = z.object({ stars: z.number().int().min(1).max(5), comment: z.string().trim().max(500).optional() });
