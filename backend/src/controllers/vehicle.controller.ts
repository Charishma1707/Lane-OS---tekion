import { BadRequestError } from '../errors/AppError';
import { singleFile } from '../middleware/upload';
import type { VehicleReaderService } from '../services/vehicleReader.service';
import { asyncHandler } from '../utils/asyncHandler';
import type { VehicleService } from '../services/vehicle.service';
import { currentUser, paramId } from './helpers';

export const createVehicleController = (vehicles: VehicleService, reader: VehicleReaderService) => ({
  readDocument: asyncHandler(async (req, res) => {
    const file = singleFile(req);
    if (!file) throw new BadRequestError('Choose a file to upload');
    res.json({ data: await reader.read(currentUser(req), file) });
  }),
  list: asyncHandler(async (req, res) => {
    const { items, meta } = await vehicles.list(currentUser(req), req.query);
    res.json({ data: items, meta });
  }),
  get: asyncHandler(async (req, res) => {
    res.json({ data: await vehicles.get(currentUser(req), paramId(req)) });
  }),
  create: asyncHandler(async (req, res) => {
    res.status(201).json({ data: await vehicles.create(currentUser(req), req.body) });
  }),
  update: asyncHandler(async (req, res) => {
    res.json({ data: await vehicles.update(currentUser(req), paramId(req), req.body) });
  }),
  remove: asyncHandler(async (req, res) => {
    await vehicles.remove(currentUser(req), paramId(req));
    res.status(204).end();
  }),
  history: asyncHandler(async (req, res) => {
    res.json({ data: await vehicles.history(currentUser(req), paramId(req)) });
  }),
});
