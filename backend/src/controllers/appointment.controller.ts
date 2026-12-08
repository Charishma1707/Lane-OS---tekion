import { asyncHandler } from '../utils/asyncHandler';
import type { AppointmentService } from '../services/appointment.service';
import { currentUser, paramId } from './helpers';

export const createAppointmentController = (appointments: AppointmentService) => ({
  list: asyncHandler(async (req, res) => {
    const { items, meta } = await appointments.list(currentUser(req), req.query as never);
    res.json({ data: items, meta });
  }),
  walkIns: asyncHandler(async (_req, res) => {
    res.json({ data: await appointments.walkInsToday() });
  }),
  get: asyncHandler(async (req, res) => {
    res.json({ data: await appointments.get(currentUser(req), paramId(req)) });
  }),
  timeline: asyncHandler(async (req, res) => {
    res.json({ data: await appointments.timeline(currentUser(req), paramId(req)) });
  }),
  eta: asyncHandler(async (req, res) => {
    res.json({ data: await appointments.eta(currentUser(req), paramId(req)) });
  }),
  cancel: asyncHandler(async (req, res) => {
    res.json({ data: await appointments.cancel(currentUser(req), paramId(req)) });
  }),
});
