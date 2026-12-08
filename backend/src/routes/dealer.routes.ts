/** Admin console routes. Everything here requires the ADMIN role. */
import { Router } from 'express';
import {
  createApprovalController, createDashboardController, createInventoryController,
  createObservabilityController, createResourceController,
} from '../controllers/dealer.controller';
import type { Container } from '../container';
import { authenticate, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.validator';
import {
  analyticsQuerySchema, approvalDecisionSchema, approvalQuerySchema, bayQuerySchema, bayUpdateSchema, calendarQuerySchema,
  inventoryQuerySchema, inventoryUpdateSchema, technicianUpdateSchema,
} from '../validators/resource.validator';

/** Admin portal routes mounted at the API root: dashboard, resources, inventory, approvals, monitoring. */
export function dealerRoutes({ services }: Container): Router {
  const router = Router();
  router.use(authenticate, requireRole('ADMIN'));

  const resources = createResourceController(services.resources);
  const inventory = createInventoryController(services.inventory);
  const approvals = createApprovalController(services.approvals);
  const dashboard = createDashboardController(services.dashboard, services.analytics);
  const observability = createObservabilityController(services.observability);
  const idParam = validate(idParamSchema, 'params');

  router.get('/dashboard/summary', dashboard.summary);
  router.get('/analytics/kpis', validate(analyticsQuerySchema, 'query'), dashboard.kpis);

  router.get('/technicians', resources.listTechnicians);
  router.patch('/technicians/:id', idParam, validate(technicianUpdateSchema), resources.updateTechnician);
  router.get('/bays/calendar', validate(calendarQuerySchema, 'query'), resources.bayCalendar);
  router.get('/bays', validate(bayQuerySchema, 'query'), resources.listBays);
  router.patch('/bays/:id', idParam, validate(bayUpdateSchema), resources.updateBay);

  router.get('/inventory', validate(inventoryQuerySchema, 'query'), inventory.list);
  router.patch('/inventory/:id', idParam, validate(inventoryUpdateSchema), inventory.updateQuantity);

  router.get('/approvals', validate(approvalQuerySchema, 'query'), approvals.list);
  router.post('/approvals/:id/decision', idParam, validate(approvalDecisionSchema), approvals.decide);

  router.get('/agent-runs', observability.listRuns);
  router.get('/agent-runs/:id', idParam, observability.getRun);
  router.get('/audit-logs', observability.auditLogs);
  return router;
}
