/** Developer view routes: read only, for developers and admins. */
import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../container';
import { authenticate, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { idParamSchema } from '../validators/common.validator';

const listQuery = z.object({ trigger: z.string().max(40).optional(), take: z.coerce.number().int().min(1).max(100).default(50) });

/** /developer: the read-only developer view of workflow runs and chats. */
export function developerRoutes({ services }: Container): Router {
  const router = Router();
  router.use(authenticate, requireRole('DEVELOPER', 'ADMIN'));
  router.get('/runs', asyncHandler(async (req, res) => {
    const { take, trigger } = listQuery.parse(req.query);
    res.json({ data: await services.developer.runs(take, trigger) });
  }));
  router.get('/runs/:id', validate(idParamSchema, 'params'), asyncHandler(async (req, res) => {
    res.json({ data: await services.developer.run(String(req.params.id)) });
  }));
  router.get('/chats', asyncHandler(async (_req, res) => {
    res.json({ data: await services.developer.chats() });
  }));
  router.get('/chats/:id', validate(idParamSchema, 'params'), asyncHandler(async (req, res) => {
    res.json({ data: await services.developer.chat(String(req.params.id)) });
  }));
  return router;
}
