import { z } from 'zod';
import { LANGUAGES } from '../config/languages';

const minuteOfDay = z.coerce.number().int().min(0).max(1439);
const trimmedList = (max: number, len: number) => z.array(z.string().trim().min(2).max(len)).max(max);

export const updateTechnicianProfileSchema = z.object({
  skills: z.array(z.string().trim().min(2).max(30)).min(1, 'Choose at least one skill').max(20).optional(),
  languages: z.array(z.enum(LANGUAGES)).max(11).optional(),
  specializations: trimmedList(15, 80).optional(),
  certifications: z.array(z.object({ name: z.string().trim().min(2).max(100), issuer: z.string().trim().max(100).optional(), year: z.coerce.number().int().min(1970).max(2100).optional() })).max(15).optional(),
  experienceYears: z.coerce.number().int().min(0).max(60).optional(),
  bio: z.string().trim().max(500).optional(),
  shiftStartMin: minuteOfDay.optional(),
  shiftEndMin: minuteOfDay.optional(),
}).refine((v) => v.shiftStartMin == null || v.shiftEndMin == null || v.shiftEndMin > v.shiftStartMin, { path: ['shiftEndMin'], message: 'Shift must end after it starts' });

export const describeSkillsSchema = z.object({ text: z.string().trim().min(3).max(600) });

export const jobsQuerySchema = z.object({ scope: z.enum(['today', 'upcoming', 'pending', 'queue', 'all']).default('today') });

export const stageSchema = z.object({
  stage: z.enum(['INSPECTION_STARTED', 'DIAGNOSIS_COMPLETE', 'WAITING_FOR_PARTS', 'WAITING_FOR_APPROVAL', 'REPAIR_IN_PROGRESS', 'QUALITY_CHECK', 'VEHICLE_READY']),
  note: z.string().trim().max(300).optional(),
});
export const noteSchema = z.object({ text: z.string().trim().min(2).max(1000), visibleToCustomer: z.boolean().default(false) });
export const partsRequestSchema = z.object({
  items: z.array(z.object({ partName: z.string().trim().min(2).max(100), quantity: z.coerce.number().int().min(1).max(50).default(1), reason: z.string().trim().min(3).max(300) })).min(1).max(10),
});
export const etaSchema = z.object({
  newEnd: z.coerce.date().optional(),
  addMinutes: z.coerce.number().int().min(5).max(24 * 60).optional(),
  reason: z.string().trim().min(3).max(300),
}).refine((v) => v.newEnd || v.addMinutes, { message: 'Give a new end time or how many minutes to add', path: ['newEnd'] });
export const messageSchema = z.object({ text: z.string().trim().min(2).max(600) });
export const outcomeSchema = z.object({ actualFault: z.string().trim().min(2).max(120), note: z.string().trim().max(1000).optional() });

export const captionSchema = z.object({ caption: z.string().trim().max(200).optional(), title: z.string().trim().max(120).optional() });
export const jobIdSchema = z.object({ id: z.string().uuid() });

export type UpdateTechnicianProfileInput = z.infer<typeof updateTechnicianProfileSchema>;
