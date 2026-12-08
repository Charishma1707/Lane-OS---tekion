import { Router } from 'express';
import type { Container } from '../container';
import { prisma } from '../database/prisma';
import { assistantRoutes } from './assistant.routes';
import { adminAccountRoutes, authRoutes } from './auth.routes';
import { directoryRoutes } from './directory.routes';
import { followUpRoutes } from './followUp.routes';
import { reminderRoutes } from './reminder.routes';
import { extraPartRoutes } from './extraPart.routes';
import { serviceLineRoutes } from './serviceLine.routes';
import { appointmentRoutes, notificationRoutes, vehicleRoutes } from './customer.routes';
import { technicianRoutes } from './technician.routes';
import { warehouseRoutes } from './warehouse.routes';
import { publicRoutes } from './public.routes';
import { dealerRoutes } from './dealer.routes';
import { developerRoutes } from './developer.routes';
import { bookingRoutes, complaintRoutes, documentRoutes } from './workflow.routes';

/** Liveness is cheap; readiness also checks the database (used by Render health checks). */
function healthRoutes(): Router {
  const router = Router();
  router.get('/health', (_req, res) => res.json({ status: 'ok', service: 'laneos-backend' }));
  router.get('/health/ready', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ready', database: 'up' });
    } catch {
      res.status(503).json({ status: 'degraded', database: 'down' });
    }
  });
  return router;
}

/** Every route: health checks at the root, the API under /api/v1. */
export function buildRouter(container: Container): Router {
  const api = Router();
  api.use('/auth', authRoutes(container));
  api.use('/public', publicRoutes(container));
  api.use('/developer', developerRoutes(container)); // before the routers mounted at '/', which are admin only
  api.use('/technician', technicianRoutes(container));
  api.use('/directory', directoryRoutes(container));
  api.use('/follow-ups', followUpRoutes(container));
  api.use('/reminders', reminderRoutes(container));
  api.use('/extra-parts', extraPartRoutes(container));
  api.use('/visit-services', serviceLineRoutes(container));
  api.use('/admin', adminAccountRoutes(container));
  api.use('/vehicles', vehicleRoutes(container));
  api.use('/assistant', assistantRoutes(container));
  api.use('/appointments', appointmentRoutes(container));
  api.use('/notifications', notificationRoutes(container));
  api.use('/complaints', complaintRoutes(container));
  api.use('/documents', documentRoutes(container));
  api.use('/', bookingRoutes(container));
  api.use('/parts', warehouseRoutes(container));
  api.use('/', dealerRoutes(container));

  const root = Router();
  root.use(healthRoutes());
  root.use('/api/v1', api);
  return root;
}
