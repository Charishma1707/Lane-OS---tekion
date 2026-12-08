/** Extra parts found during a repair: the customer approves, the admin decides after a no, the technician explains. */
import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../container';
import { BadRequestError } from '../errors/AppError';
import { authenticate, requireRole } from '../middleware/auth';
import { singleFile, singleFileUpload } from '../middleware/upload';
import { validate } from '../middleware/validate';
import { currentUser, paramId } from '../controllers/helpers';
import { asyncHandler } from '../utils/asyncHandler';

const jobParams = z.object({ id: z.string().uuid() });
const partParams = z.object({ id: z.string().uuid(), requestId: z.string().uuid() });
const answerSchema = z.object({ approve: z.boolean(), priceInr: z.number().int().min(0).max(1_000_000).optional() });

/** /extra-parts: parts found during a repair and the customer's approval. */
export function extraPartRoutes({ services }: Container): Router {
  const router = Router();
  const parts = services.partApproval;
  const part = validate(partParams, 'params');
  router.use(authenticate);

  router.get('/:id', validate(jobParams, 'params'), asyncHandler(async (req, res) => { res.json({ data: await parts.list(currentUser(req), paramId(req)) }); }));
  router.post('/:id/:requestId/answer', requireRole('CUSTOMER', 'ADMIN'), part, validate(answerSchema), asyncHandler(async (req, res) => {
    res.json({ data: await parts.answer(currentUser(req), paramId(req), String(req.params.requestId), req.body) });
  }));
  router.post('/:id/:requestId/drop', requireRole('ADMIN'), part, asyncHandler(async (req, res) => {
    res.json({ data: await parts.drop(paramId(req), String(req.params.requestId)) });
  }));
  router.post('/:id/:requestId/voice', requireRole('TECHNICIAN'), part, singleFileUpload, asyncHandler(async (req, res) => {
    const file = singleFile(req);
    if (!file) throw new BadRequestError('Record your explanation first');
    res.status(201).json({ data: await parts.addVoice(currentUser(req), paramId(req), String(req.params.requestId), file) });
  }));
  return router;
}
