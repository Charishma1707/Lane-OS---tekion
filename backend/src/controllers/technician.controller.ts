import { BadRequestError } from '../errors/AppError';
import { singleFile } from '../middleware/upload';
import type { TechnicianService } from '../services/technician.service';
import { asyncHandler } from '../utils/asyncHandler';
import { currentUser, paramId } from './helpers';

export const createTechnicianController = (tech: TechnicianService) => ({
  profile: asyncHandler(async (req, res) => { res.json({ data: await tech.profile(currentUser(req)) }); }),
  updateProfile: asyncHandler(async (req, res) => { res.json({ data: await tech.updateProfile(currentUser(req), req.body) }); }),
  skills: asyncHandler(async (req, res) => { res.json({ data: await tech.skills(currentUser(req)) }); }),
  describeSkills: asyncHandler(async (req, res) => { res.json({ data: await tech.suggestSkills(req.body.text) }); }),
  voiceSkills: asyncHandler(async (req, res) => {
    const file = singleFile(req);
    if (!file) throw new BadRequestError('Attach the recording as the "file" field');
    res.json({ data: await tech.suggestSkillsFromVoice(currentUser(req), file) });
  }),
  dashboard: asyncHandler(async (req, res) => { res.json({ data: await tech.dashboard(currentUser(req)) }); }),
  jobs: asyncHandler(async (req, res) => { res.json({ data: await tech.jobs(currentUser(req), (req.query as { scope: 'today' }).scope) }); }),
  job: asyncHandler(async (req, res) => { res.json({ data: await tech.job(currentUser(req), paramId(req)) }); }),
  outcome: asyncHandler(async (req, res) => { res.status(201).json({ data: await tech.recordOutcome(currentUser(req), paramId(req), req.body) }); }),
  setStage: asyncHandler(async (req, res) => { res.json({ data: await tech.setStage(currentUser(req), paramId(req), req.body.stage, req.body.note) }); }),
  addNote: asyncHandler(async (req, res) => { res.status(201).json({ data: await tech.addNote(currentUser(req), paramId(req), req.body.text, req.body.visibleToCustomer) }); }),
  requestParts: asyncHandler(async (req, res) => { res.status(201).json({ data: await tech.requestParts(currentUser(req), paramId(req), req.body.items) }); }),
  changeEta: asyncHandler(async (req, res) => { res.json({ data: await tech.changeEta(currentUser(req), paramId(req), req.body) }); }),
  message: asyncHandler(async (req, res) => { res.json({ data: await tech.messageCustomer(currentUser(req), paramId(req), req.body.text) }); }),
  photo: asyncHandler(async (req, res) => {
    const file = singleFile(req);
    if (!file) throw new BadRequestError('Choose a photo to upload');
    res.status(201).json({ data: await tech.addPhoto(currentUser(req), paramId(req), file, req.body.caption) });
  }),
  inspectionReport: asyncHandler(async (req, res) => {
    const file = singleFile(req);
    if (!file) throw new BadRequestError('Choose a report to upload');
    res.status(201).json({ data: await tech.addInspectionReport(currentUser(req), paramId(req), file, req.body.title) });
  }),
});
