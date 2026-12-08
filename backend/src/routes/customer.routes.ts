/** Routes both customers and staff use; ownership is enforced in the services. */
import { Router } from 'express';
import { createAppointmentController } from '../controllers/appointment.controller';
import { createNotificationController } from '../controllers/dealer.controller';
import { createReviewController } from '../controllers/review.controller';
import { createVehicleController } from '../controllers/vehicle.controller';
import { createVehicleDocumentController } from '../controllers/vehicleDocument.controller';
import { singleFileUpload } from '../middleware/upload';
import { documentParamsSchema, uploadDocumentSchema } from '../validators/vehicleDocument.validator';
import type { Container } from '../container';
import { authenticate, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.validator';
import { reviewDecisionSchema, reviewSchema } from '../validators/review.validator';
import { appointmentListQuerySchema } from '../validators/resource.validator';
import { createVehicleSchema, updateVehicleSchema } from '../validators/vehicle.validator';

/** /vehicles: a customer's cars, their history and their document library. */
export function vehicleRoutes({ services }: Container): Router {
  const router = Router();
  const c = createVehicleController(services.vehicles, services.vehicleReader);
  const docs = createVehicleDocumentController(services.vehicleDocuments);
  router.use(authenticate);

  router.get('/', c.list);
  router.post('/', requireRole('CUSTOMER'), validate(createVehicleSchema), c.create);
  router.post('/read-document', requireRole('CUSTOMER'), singleFileUpload, c.readDocument);
  router.get('/:id', validate(idParamSchema, 'params'), c.get);
  router.patch('/:id', validate(idParamSchema, 'params'), validate(updateVehicleSchema), c.update);
  router.delete('/:id', validate(idParamSchema, 'params'), c.remove);
  router.get('/:id/history', validate(idParamSchema, 'params'), c.history);

  // Per-vehicle document library: service reports, invoices, warranty, insurance, registration, inspections, photos.
  router.get('/:id/documents/summary', validate(idParamSchema, 'params'), docs.summary);
  router.get('/:id/documents', validate(idParamSchema, 'params'), docs.list);
  router.post('/:id/documents', validate(idParamSchema, 'params'), singleFileUpload, validate(uploadDocumentSchema), docs.upload);
  router.delete('/:id/documents/:documentId', validate(documentParamsSchema, 'params'), docs.remove);
  return router;
}

/** /appointments: list, details, timeline, ETA, cancel, and the technician review. */
export function appointmentRoutes({ services }: Container): Router {
  const router = Router();
  const c = createAppointmentController(services.appointments);
  const review = createReviewController(services.review);
  router.use(authenticate);

  router.get('/', validate(appointmentListQuerySchema, 'query'), c.list);
  router.get('/walk-ins', requireRole('ADMIN'), c.walkIns);
  router.get('/:id', validate(idParamSchema, 'params'), c.get);
  router.get('/:id/timeline', validate(idParamSchema, 'params'), c.timeline);
  router.get('/:id/eta', validate(idParamSchema, 'params'), c.eta);
  router.post('/:id/cancel', validate(idParamSchema, 'params'), c.cancel);
  router.get('/:id/review', requireRole('ADMIN'), validate(idParamSchema, 'params'), review.options);
  router.post('/:id/review', requireRole('ADMIN'), validate(idParamSchema, 'params'), validate(reviewSchema), review.submit);
  router.post('/:id/decision', requireRole('CUSTOMER', 'ADMIN'), validate(idParamSchema, 'params'), validate(reviewDecisionSchema), review.decide);
  return router;
}

/** /notifications: in-app notifications and email history. */
export function notificationRoutes({ services }: Container): Router {
  const router = Router();
  const c = createNotificationController(services.notifications);
  router.use(authenticate);

  router.get('/', c.list);
  router.get('/emails', c.emails);
  router.post('/read-all', c.markAllRead);
  router.post('/:id/read', validate(idParamSchema, 'params'), c.markRead);
  return router;
}
