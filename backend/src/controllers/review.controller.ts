import type { ReviewService } from '../services/review.service';
import { asyncHandler } from '../utils/asyncHandler';
import { currentUser, paramId } from './helpers';

export const createReviewController = (review: ReviewService) => ({
  options: asyncHandler(async (req, res) => { res.json({ data: await review.options(currentUser(req), paramId(req)) }); }),
  submit: asyncHandler(async (req, res) => { res.json({ data: await review.review(currentUser(req), paramId(req), req.body) }); }),
  decide: asyncHandler(async (req, res) => { res.json({ data: await review.customerDecision(currentUser(req), paramId(req), req.body) }); }),
});
