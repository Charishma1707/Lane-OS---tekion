import { z } from 'zod';

export const uploadDocumentSchema = z.object({
  type: z.enum(['SERVICE_REPORT', 'INVOICE', 'WARRANTY', 'INSURANCE', 'REGISTRATION', 'INSPECTION_REPORT', 'IMAGE', 'OTHER']),
  title: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(120).optional()),
});
export const documentParamsSchema = z.object({ id: z.string().uuid(), documentId: z.string().uuid() });
