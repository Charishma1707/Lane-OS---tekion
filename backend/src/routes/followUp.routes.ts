/** The check-in after a repair: customers answer it, admins send it and decide what happens. */
import { Router } from 'express';
import { createFollowUpController } from '../controllers/followUp.controller';
import type { Container } from '../container';
import { authenticate, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.validator';
import { followUpAnswerSchema, followUpBookSchema, followUpCloseSchema } from '../validators/followUp.validator';

/** /follow-ups: the check-in after a repair and the admin's handling of problems. */
export function followUpRoutes({ services }: Container): Router {
  const router = Router();
  const c = createFollowUpController(services.followUps);
  const id = validate(idParamSchema, 'params');
  router.use(authenticate);

  router.get('/mine', requireRole('CUSTOMER'), c.mine);
  router.post('/visits/:id/answer', requireRole('CUSTOMER'), id, validate(followUpAnswerSchema), c.answer);
  router.get('/', requireRole('ADMIN'), c.overview);
  router.post('/visits/:id', requireRole('ADMIN'), id, c.ask);
  router.post('/:id/book', requireRole('ADMIN'), id, validate(followUpBookSchema), c.book);
  router.post('/:id/close', requireRole('ADMIN'), id, validate(followUpCloseSchema), c.close);
  return router;
}
