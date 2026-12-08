import { Router } from 'express';
import {
  createBookingController, createComplaintController, createRepairController, createSimulationController,
} from '../controllers/workflow.controller';
import type { Container } from '../container';
import { authenticate, requireRole } from '../middleware/auth';
import { complaintUpload, singleImageUpload } from '../middleware/upload';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.validator';
import {
  answerComplaintSchema, bookingSchema, repairAdvanceSchema, repairMediaSchema, submitComplaintSchema, walkInSchema,
} from '../validators/workflow.validator';

const STAFF = ['ADMIN'] as const;
/** Technicians may update repairs; the repair service checks the job is assigned to them. */
const REPAIR = ['TECHNICIAN', 'ADMIN'] as const;

/** Customer intake: complaints (text, voice, photos) and service documents. */
export function complaintRoutes({ services }: Container): Router {
  const router = Router();
  const c = createComplaintController(services.complaints, services.documents);
  router.use(authenticate);

  router.get('/', requireRole('CUSTOMER'), c.list);
  router.post('/', complaintUpload, validate(submitComplaintSchema), c.submit);
  router.get('/:id', validate(idParamSchema, 'params'), c.get);
  router.post('/:id/answer', validate(idParamSchema, 'params'), complaintUpload, validate(answerComplaintSchema), c.answer);
  return router;
}

/** /documents: a customer's service documents (list and upload). */
export function documentRoutes({ services }: Container): Router {
  const router = Router();
  const c = createComplaintController(services.complaints, services.documents);
  router.use(authenticate, requireRole('CUSTOMER'));
  router.get('/', c.listDocuments);
  router.post('/', singleImageUpload, c.uploadDocument);
  return router;
}

/** Booking, walk-ins and repair progress. */
export function bookingRoutes({ services }: Container): Router {
  const router = Router();
  const booking = createBookingController(services.booking, services.walkIns);
  const repair = createRepairController(services.repairs);
  const sim = createSimulationController(services.demo, services.aiClient);
  router.use(authenticate);

  router.post('/appointments', validate(bookingSchema), booking.book);
  router.post('/walk-ins', requireRole(...STAFF), validate(walkInSchema), booking.walkIn);
  router.post('/repairs/:id/advance', requireRole(...REPAIR), validate(idParamSchema, 'params'), validate(repairAdvanceSchema), repair.advance);
  router.post('/repairs/:id/media', requireRole(...REPAIR), validate(idParamSchema, 'params'), singleImageUpload, validate(repairMediaSchema), repair.addMedia);

  router.post('/simulate/reset', requireRole(...STAFF), sim.reset);
  router.get('/ai/status', requireRole(...STAFF), sim.aiStatus);
  return router;
}
