/** Controllers for the AI-driven flows: complaints, documents, bookings, walk-ins, repairs, simulation. */
import { BadRequestError } from '../errors/AppError';
import type { AiClient } from '../interfaces/aiClient';
import { filesOf, singleFile } from '../middleware/upload';
import type { BookingService } from '../services/booking.service';
import type { ComplaintService } from '../services/complaint.service';
import type { DemoService } from '../services/demo.service';
import type { DocumentService } from '../services/document.service';
import type { RepairService } from '../services/repair.service';
import type { WalkInService } from '../services/walkIn.service';
import { asyncHandler } from '../utils/asyncHandler';
import { currentUser, paramId } from './helpers';

export const createComplaintController = (complaints: ComplaintService, documents: DocumentService) => ({
  submit: asyncHandler(async (req, res) => {
    res.status(201).json({ data: await complaints.submit(currentUser(req), req.body, filesOf(req)) });
  }),
  answer: asyncHandler(async (req, res) => {
    res.json({ data: await complaints.answer(currentUser(req), paramId(req), req.body.answer, filesOf(req)) });
  }),
  get: asyncHandler(async (req, res) => {
    res.json({ data: await complaints.get(currentUser(req), paramId(req)) });
  }),
  list: asyncHandler(async (req, res) => {
    res.json({ data: await complaints.list(currentUser(req)) });
  }),
  uploadDocument: asyncHandler(async (req, res) => {
    const file = singleFile(req);
    if (!file) throw new BadRequestError('Attach a document (PDF or photo) in the "file" field');
    res.status(201).json({ data: await documents.upload(currentUser(req), file) });
  }),
  listDocuments: asyncHandler(async (req, res) => {
    res.json({ data: await documents.list(currentUser(req)) });
  }),
});

export const createBookingController = (bookings: BookingService, walkIns: WalkInService) => ({
  book: asyncHandler(async (req, res) => {
    res.status(201).json({ data: await bookings.book(currentUser(req), req.body) });
  }),
  walkIn: asyncHandler(async (req, res) => {
    res.status(201).json({ data: await walkIns.create(currentUser(req), req.body) });
  }),
});

export const createRepairController = (repairs: RepairService) => ({
  advance: asyncHandler(async (req, res) => {
    res.json({ data: await repairs.advance(currentUser(req), paramId(req), req.body.note) });
  }),
  addMedia: asyncHandler(async (req, res) => {
    const file = singleFile(req);
    if (!file) throw new BadRequestError('Attach a photo in the "file" field');
    res.status(201).json({ data: await repairs.addMedia(currentUser(req), paramId(req), file, req.body.caption) });
  }),
});

export const createSimulationController = (demo: DemoService, ai: AiClient) => ({
  reset: asyncHandler(async (_req, res) => {
    res.json({ data: await demo.reset() });
  }),
  aiStatus: asyncHandler(async (_req, res) => {
    res.json({ data: await ai.status() });
  }),
});
