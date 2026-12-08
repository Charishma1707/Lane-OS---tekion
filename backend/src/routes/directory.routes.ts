/** What customers see about technicians, booking with one, and rating a finished visit. */
import { Router } from 'express';
import { createDirectoryController } from '../controllers/directory.controller';
import type { Container } from '../container';
import { authenticate, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.validator';
import { checkupSchema, directoryQuerySchema, ratingSchema } from '../validators/directory.validator';

/** /directory: technicians customers can choose, check-up bookings with them, and visit ratings. */
export function directoryRoutes({ services }: Container): Router {
  const router = Router();
  const c = createDirectoryController(services.directory);
  const id = validate(idParamSchema, 'params');
  const query = validate(directoryQuerySchema, 'query');
  router.use(authenticate);

  router.get('/technicians', requireRole('CUSTOMER', 'ADMIN'), query, c.list);
  router.get('/technicians/:id', requireRole('CUSTOMER', 'ADMIN'), id, query, c.detail);
  router.post('/technicians/:id/checkups', requireRole('CUSTOMER'), id, validate(checkupSchema), c.checkup);
  router.post('/visits/:id/rating', requireRole('CUSTOMER'), id, validate(ratingSchema), c.rate);
  return router;
}
