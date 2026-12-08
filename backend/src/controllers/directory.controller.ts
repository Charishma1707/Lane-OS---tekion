import type { AppLanguage } from '../config/languages';
import { BadRequestError } from '../errors/AppError';
import { singleFile } from '../middleware/upload';
import type { TechnicianDirectoryService } from '../services/technicianDirectory.service';
import { asyncHandler } from '../utils/asyncHandler';
import { currentUser, paramId } from './helpers';

const lang = (query: unknown) => (query as { lang: AppLanguage }).lang;

export const createDirectoryController = (directory: TechnicianDirectoryService) => ({
  list: asyncHandler(async (req, res) => { res.json({ data: await directory.list(currentUser(req), lang(req.query)) }); }),
  detail: asyncHandler(async (req, res) => { res.json({ data: await directory.detail(currentUser(req), paramId(req), lang(req.query)) }); }),
  checkup: asyncHandler(async (req, res) => { res.status(201).json({ data: await directory.bookCheckup(currentUser(req), paramId(req), req.body) }); }),
  rate: asyncHandler(async (req, res) => { res.status(201).json({ data: await directory.rate(currentUser(req), paramId(req), req.body) }); }),
  photo: asyncHandler(async (req, res) => {
    const file = singleFile(req);
    if (!file) throw new BadRequestError('Choose a photo to upload');
    res.status(201).json({ data: await directory.setPhoto(currentUser(req), file) });
  }),
});
