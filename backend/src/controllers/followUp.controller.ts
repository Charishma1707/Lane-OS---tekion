import type { FollowUpService } from '../services/followUp.service';
import { asyncHandler } from '../utils/asyncHandler';
import { currentUser, paramId } from './helpers';

export const createFollowUpController = (followUps: FollowUpService) => ({
  mine: asyncHandler(async (req, res) => { res.json({ data: await followUps.mine(currentUser(req)) }); }),
  answer: asyncHandler(async (req, res) => { res.json({ data: await followUps.answer(currentUser(req), paramId(req), req.body) }); }),
  overview: asyncHandler(async (_req, res) => { res.json({ data: await followUps.overview() }); }),
  ask: asyncHandler(async (req, res) => { res.status(201).json({ data: await followUps.ask(paramId(req)) }); }),
  book: asyncHandler(async (req, res) => { res.status(201).json({ data: await followUps.book(currentUser(req), paramId(req), req.body) }); }),
  close: asyncHandler(async (req, res) => { res.json({ data: await followUps.close(paramId(req), req.body) }); }),
});
