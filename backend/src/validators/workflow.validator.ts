import { z } from 'zod';
import { LANGUAGES } from '../config/languages';
import { istDateKey } from '../utils/time';
import { vehicleSchema, walkInCustomerSchema } from './auth.validator';

const BOOKING_DAYS_AHEAD = 90;

/** A visit day the customer can really have: a date that exists, from today (India time) up to 90 days ahead. */
const visitDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a real date.').superRefine((value, ctx) => {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Choose a real date.' });
  } else if (value < istDateKey(new Date())) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Choose a date from today onwards.' });
  } else if (value > istDateKey(new Date(Date.now() + BOOKING_DAYS_AHEAD * 86_400_000))) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Choose a date within the next ${BOOKING_DAYS_AHEAD} days.` });
  }
});

export const submitComplaintSchema = z.object({
  vehicleId: z.string().uuid(),
  text: z.string().trim().max(2000).optional(),
  chatId: z.string().uuid().optional(), // made by the browser, so a resent first message is not saved twice
  language: z.enum(LANGUAGES).default('en'),
});

// A turn may be words, a voice note or photos; the service refuses one with none of them.
export const answerComplaintSchema = z.object({ answer: z.string().trim().max(1000).optional() });

/** More services in the same visit; `recommended` marks the ones we suggested. */
export const extraServicesSchema = z.array(z.object({ serviceTypeId: z.string().uuid(), recommended: z.boolean().optional() })).max(10);

export const bookingSchema = z.object({
  diagnosisId: z.string().uuid(),
  preferredDate: visitDay.optional(),
  preferredTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  customerNote: z.string().trim().max(1000).optional(),
  technicianId: z.string().uuid().optional(),
  extraServices: extraServicesSchema.optional(),
});

/** Booking straight from the services list, without describing a problem first. The first service is the main one. */
export const serviceBookingSchema = bookingSchema.omit({ diagnosisId: true, extraServices: true }).extend({
  vehicleId: z.string().uuid(),
  services: z.array(z.object({ serviceTypeId: z.string().uuid(), recommended: z.boolean().optional() })).min(1, 'Choose at least one service').max(10),
});

export const addServiceSchema = z.object({ serviceTypeId: z.string().uuid(), reason: z.string().trim().min(5, 'Say why it is needed').max(500) });
export const answerServiceSchema = z.object({ approve: z.boolean() });
export const serviceOptionsSchema = z.object({ vehicleId: z.string().uuid().optional(), diagnosisId: z.string().uuid().optional(), lang: z.enum(LANGUAGES).default('en') });

/** A car already on file, or a new person with their car. */
export const walkInSchema = z.object({
  text: z.string().trim().min(5).max(2000),
  vehicleId: z.string().uuid().optional(),
  customer: walkInCustomerSchema.optional(),
  vehicle: vehicleSchema.optional(),
}).refine((v) => (v.vehicleId ? !v.customer && !v.vehicle : Boolean(v.customer && v.vehicle)), {
  path: ['vehicleId'], message: 'Choose a car, or enter the customer and car details',
});

export type WalkInInput = z.infer<typeof walkInSchema>;

export const repairAdvanceSchema = z.object({ note: z.string().trim().max(300).optional() });
export const repairMediaSchema = z.object({ caption: z.string().trim().max(200).optional() });

