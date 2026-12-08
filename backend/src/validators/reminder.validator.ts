import { z } from 'zod';
import { bookingSchema } from './workflow.validator';

/** Booking a reminded service: the same choices as any booking, the service is already known. */
export const reminderBookSchema = bookingSchema.omit({ diagnosisId: true });

/** The admin may try the run on one customer first. */
export const reminderRunSchema = z.object({ customerEmail: z.string().trim().email().optional() });
