/** /visit-services: the services list to choose from, booking from it, and services added during a visit. */
import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../container';
import { toAppLanguage } from '../config/languages';
import { authenticate, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { currentUser, paramId } from '../controllers/helpers';
import { asyncHandler } from '../utils/asyncHandler';
import { addServiceSchema, answerServiceSchema, serviceBookingSchema, serviceOptionsSchema } from '../validators/workflow.validator';

const jobParams = z.object({ id: z.string().uuid() });
const lineParams = z.object({ id: z.string().uuid(), lineId: z.string().uuid() });
const langOf = (value: unknown) => toAppLanguage(typeof value === 'string' ? value : undefined);

export function serviceLineRoutes({ services }: Container): Router {
  const router = Router();
  const lines = services.serviceLines;
  router.use(authenticate);

  router.get('/options', validate(serviceOptionsSchema, 'query'), asyncHandler(async (req, res) => {
    const { vehicleId, diagnosisId } = req.query as { vehicleId?: string; diagnosisId?: string };
    res.json({ data: await lines.options(currentUser(req), { vehicleId, diagnosisId }, langOf(req.query.lang)) });
  }));
  router.post('/book', requireRole('CUSTOMER'), validate(serviceBookingSchema), asyncHandler(async (req, res) => {
    res.status(201).json({ data: await lines.book(currentUser(req), req.body) });
  }));
  router.get('/:id', validate(jobParams, 'params'), asyncHandler(async (req, res) => {
    res.json({ data: await lines.list(currentUser(req), paramId(req), langOf(req.query.lang)) });
  }));
  router.post('/:id', requireRole('TECHNICIAN', 'ADMIN'), validate(jobParams, 'params'), validate(addServiceSchema), asyncHandler(async (req, res) => {
    res.status(201).json({ data: await lines.add(currentUser(req), paramId(req), req.body) });
  }));
  router.post('/:id/:lineId/answer', requireRole('CUSTOMER', 'ADMIN'), validate(lineParams, 'params'), validate(answerServiceSchema), asyncHandler(async (req, res) => {
    res.json({ data: await lines.answer(currentUser(req), paramId(req), String(req.params.lineId), req.body.approve) });
  }));
  return router;
}
