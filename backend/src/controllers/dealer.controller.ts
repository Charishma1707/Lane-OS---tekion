/** Dealer-portal controllers: resources, inventory, approvals, dashboard, analytics, monitoring. */
import { asyncHandler } from '../utils/asyncHandler';
import type { AnalyticsService } from '../services/analytics.service';
import type { ApprovalService } from '../services/approval.service';
import type { DashboardService } from '../services/dashboard.service';
import type { InventoryService } from '../services/inventory.service';
import type { NotificationService } from '../services/notification.service';
import type { ObservabilityService } from '../services/observability.service';
import type { ResourceService } from '../services/resource.service';
import { currentUser, paramId, staffDealershipId } from './helpers';

export const createResourceController = (resources: ResourceService) => ({
  listTechnicians: asyncHandler(async (req, res) => {
    res.json({ data: await resources.listTechnicians(staffDealershipId(req)) });
  }),
  updateTechnician: asyncHandler(async (req, res) => {
    res.json({ data: await resources.updateTechnician(currentUser(req), paramId(req), req.body) });
  }),
  listBays: asyncHandler(async (req, res) => {
    res.json({ data: await resources.listBays(staffDealershipId(req), (req.query as { date?: string }).date) });
  }),
  bayCalendar: asyncHandler(async (req, res) => {
    res.json({ data: await resources.calendar(staffDealershipId(req), (req.query as { month: string }).month) });
  }),
  updateBay: asyncHandler(async (req, res) => {
    res.json({ data: await resources.updateBay(currentUser(req), paramId(req), req.body) });
  }),
});

export const createInventoryController = (inventory: InventoryService) => ({
  list: asyncHandler(async (req, res) => {
    const { items, meta } = await inventory.list(staffDealershipId(req), req.query as never);
    res.json({ data: items, meta });
  }),
  updateQuantity: asyncHandler(async (req, res) => {
    res.json({ data: await inventory.updateQuantity(currentUser(req), paramId(req), req.body.quantity) });
  }),
});

export const createApprovalController = (approvals: ApprovalService) => ({
  list: asyncHandler(async (req, res) => {
    res.json({ data: await approvals.list(req.query as never) });
  }),
  decide: asyncHandler(async (req, res) => {
    res.json({ data: await approvals.decide(currentUser(req), paramId(req), req.body.decision, req.body.comment) });
  }),
});

export const createDashboardController = (dashboard: DashboardService, analytics: AnalyticsService) => ({
  summary: asyncHandler(async (req, res) => {
    res.json({ data: await dashboard.summary(staffDealershipId(req)) });
  }),
  kpis: asyncHandler(async (req, res) => {
    const { days } = req.query as unknown as { days: number };
    res.json({ data: await analytics.kpis(staffDealershipId(req), days) });
  }),
});

export const createObservabilityController = (observability: ObservabilityService) => ({
  listRuns: asyncHandler(async (_req, res) => {
    res.json({ data: await observability.listRuns() });
  }),
  getRun: asyncHandler(async (req, res) => {
    res.json({ data: await observability.getRun(paramId(req)) });
  }),
  auditLogs: asyncHandler(async (_req, res) => {
    res.json({ data: await observability.auditLogs() });
  }),
});

export const createNotificationController = (notifications: NotificationService) => ({
  list: asyncHandler(async (req, res) => {
    const { items, unread, meta } = await notifications.list(currentUser(req), req.query);
    res.json({ data: items, meta: { ...meta, unread } });
  }),
  markRead: asyncHandler(async (req, res) => {
    await notifications.markRead(currentUser(req), paramId(req));
    res.status(204).end();
  }),
  markAllRead: asyncHandler(async (req, res) => {
    await notifications.markAllRead(currentUser(req));
    res.status(204).end();
  }),
  emails: asyncHandler(async (req, res) => {
    res.json({ data: await notifications.emailHistory(currentUser(req)) });
  }),
});
