/** Admin: warehouses (view only), orders from them, and the parts requested for jobs. */
import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../container';
import { currentUser, paramId, staffDealershipId } from '../controllers/helpers';
import { authenticate, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.validator';
import { asyncHandler } from '../utils/asyncHandler';

const orderSchema = z.object({
  warehouseId: z.string().uuid(), partId: z.string().uuid(), quantity: z.number().int().min(1).max(500), appointmentId: z.string().uuid().optional(),
});
const orderDecisionSchema = z.object({ action: z.enum(['RECEIVED', 'CANCELLED']) });
const decisionSchema = z.object({ action: z.enum(['ARRIVED', 'REJECTED']) });

/** /parts: warehouses, part orders and late-part handling. */
export function warehouseRoutes({ services }: Container): Router {
  const router = Router();
  const parts = services.partSourcing;
  const orders = services.warehouseOrders;
  const idParam = validate(idParamSchema, 'params');
  router.use(authenticate, requireRole('ADMIN'));
  router.get('/warehouses', asyncHandler(async (_req, res) => { res.json({ data: await parts.warehouses() }); }));
  router.get('/warehouses/:id/stock', idParam, asyncHandler(async (req, res) => {
    res.json({ data: await orders.stock(paramId(req), typeof req.query.search === 'string' ? req.query.search.slice(0, 60) : undefined) });
  }));
  router.get('/warehouses/:id/orders', idParam, asyncHandler(async (req, res) => { res.json({ data: await orders.orders(paramId(req)) }); }));
  router.post('/warehouse-orders', validate(orderSchema), asyncHandler(async (req, res) => {
    res.status(201).json({ data: await orders.place(currentUser(req).id, staffDealershipId(req), req.body) });
  }));
  router.post('/warehouse-orders/:id/decision', idParam, validate(orderDecisionSchema), asyncHandler(async (req, res) => {
    res.json({ data: req.body.action === 'RECEIVED' ? await orders.receive(currentUser(req).id, paramId(req)) : await orders.cancel(paramId(req)) });
  }));
  router.get('/jobs/:id', idParam, asyncHandler(async (req, res) => { res.json({ data: await orders.missingParts(paramId(req)) }); }));
  router.post('/part-requests/:id/late', idParam, validate(z.object({ hours: z.number().int().min(1).max(720) })), asyncHandler(async (req, res) => {
    res.json({ data: await services.partsAgent.lateReported(paramId(req), req.body.hours) });
  }));
  // The part did not come: the desk says how many days late, and visits that need it are given a new time.
  router.post('/part-requests/:id/delay', idParam, validate(z.object({ days: z.number().int().min(1).max(30) })), asyncHandler(async (req, res) => {
    res.json({ data: await services.partsAgent.delayed(paramId(req), req.body.days) });
  }));
  router.post('/agent-runs/:id/approve', idParam, asyncHandler(async (req, res) => {
    res.json({ data: await services.partsAgent.approve(paramId(req)) });
  }));
  router.get('/part-requests', asyncHandler(async (_req, res) => { res.json({ data: await parts.requests() }); }));
  router.post('/part-requests/:id/decision', idParam, validate(decisionSchema), asyncHandler(async (req, res) => {
    await orders.assertNotOnOrder(paramId(req));
    res.json({ data: await services.technicians.decidePart(paramId(req), req.body.action) });
  }));
  return router;
}
