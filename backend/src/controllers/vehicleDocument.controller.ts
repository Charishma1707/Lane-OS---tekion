import { BadRequestError } from '../errors/AppError';
import { singleFile } from '../middleware/upload';
import type { VehicleDocumentService } from '../services/vehicleDocument.service';
import { asyncHandler } from '../utils/asyncHandler';
import { currentUser, paramId } from './helpers';

export const createVehicleDocumentController = (documents: VehicleDocumentService) => ({
  list: asyncHandler(async (req, res) => {
    const { items, meta } = await documents.list(currentUser(req), paramId(req), req.query);
    res.json({ data: items, meta });
  }),
  summary: asyncHandler(async (req, res) => {
    res.json({ data: await documents.summary(currentUser(req), paramId(req)) });
  }),
  upload: asyncHandler(async (req, res) => {
    const file = singleFile(req);
    if (!file) throw new BadRequestError('Choose a file to upload');
    res.status(201).json({ data: await documents.upload(currentUser(req), paramId(req), file, req.body) });
  }),
  remove: asyncHandler(async (req, res) => {
    await documents.remove(currentUser(req), paramId(req), String(req.params.documentId));
    res.status(204).end();
  }),
});
