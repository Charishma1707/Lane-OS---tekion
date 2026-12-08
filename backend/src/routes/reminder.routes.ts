/** Service reminders: customers see and act on theirs; admins see the value and start a run. */
import { Router } from 'express';
import { createReminderController } from '../controllers/reminder.controller';
import type { Container } from '../container';
import { authenticate, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.validator';
import { reminderBookSchema, reminderRunSchema } from '../validators/reminder.validator';

/** /reminders: a customer's due-service reminders (dismiss, book) and the admin's list and manual run. */
export function reminderRoutes({ services }: Container): Router {
  const router = Router();
  const c = createReminderController(services.reminders);
  const id = validate(idParamSchema, 'params');
  router.use(authenticate);

  router.get('/mine', requireRole('CUSTOMER'), c.mine);
  router.post('/:id/dismiss', requireRole('CUSTOMER'), id, c.dismiss);
  router.post('/:id/book', requireRole('CUSTOMER'), id, validate(reminderBookSchema), c.book);
  router.get('/', requireRole('ADMIN'), c.overview);
  router.post('/run', requireRole('ADMIN'), validate(reminderRunSchema), c.run);
  return router;
}
