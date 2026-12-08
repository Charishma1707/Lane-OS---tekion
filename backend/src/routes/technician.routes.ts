/** Technician portal API. Every route needs the TECHNICIAN role, and every job route checks the job is assigned to the caller. */
import { Router } from 'express';
import { createDirectoryController } from '../controllers/directory.controller';
import { createReviewController } from '../controllers/review.controller';
import { createTechnicianController } from '../controllers/technician.controller';
import type { Container } from '../container';
import { authenticate, requireRole } from '../middleware/auth';
import { singleFileUpload } from '../middleware/upload';
import { validate } from '../middleware/validate';
import { reviewSchema } from '../validators/review.validator';
import {
  captionSchema, outcomeSchema, describeSkillsSchema, etaSchema, jobIdSchema, jobsQuerySchema, messageSchema, noteSchema, partsRequestSchema,
  stageSchema, updateTechnicianProfileSchema,
} from '../validators/technician.validator';

/** /technician: a technician's own jobs, profile and repair actions. */
export function technicianRoutes({ services }: Container): Router {
  const directory = createDirectoryController(services.directory);
  const review = createReviewController(services.review);
  const router = Router();
  const c = createTechnicianController(services.technicians);
  const job = validate(jobIdSchema, 'params');
  router.use(authenticate, requireRole('TECHNICIAN'));

  router.get('/profile', c.profile);
  router.patch('/profile', validate(updateTechnicianProfileSchema), c.updateProfile);
  router.get('/skills', c.skills);
  router.post('/profile/describe', validate(describeSkillsSchema), c.describeSkills);
  router.post('/profile/voice', singleFileUpload, c.voiceSkills);
  router.post('/profile/photo', singleFileUpload, directory.photo);

  router.get('/dashboard', c.dashboard);
  router.get('/jobs', validate(jobsQuerySchema, 'query'), c.jobs);
  router.get('/jobs/:id', job, c.job);
  router.get('/jobs/:id/review', job, review.options);
  router.post('/jobs/:id/review', job, validate(reviewSchema), review.submit);
  router.post('/jobs/:id/stage', job, validate(stageSchema), c.setStage);
  router.post('/jobs/:id/notes', job, validate(noteSchema), c.addNote);
  router.post('/jobs/:id/parts', job, validate(partsRequestSchema), c.requestParts);
  router.post('/jobs/:id/outcome', job, validate(outcomeSchema), c.outcome);
  router.post('/jobs/:id/eta', job, validate(etaSchema), c.changeEta);
  router.post('/jobs/:id/message', job, validate(messageSchema), c.message);
  router.post('/jobs/:id/photos', job, singleFileUpload, validate(captionSchema), c.photo);
  router.post('/jobs/:id/inspection-report', job, singleFileUpload, validate(captionSchema), c.inspectionReport);
  return router;
}
