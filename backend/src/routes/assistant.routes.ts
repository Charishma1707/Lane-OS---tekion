/** Voice and text assistant. Any signed-in user may use it; answers come from the shared knowledge base. */
import { Router } from 'express';
import { createAssistantController } from '../controllers/assistant.controller';
import type { Container } from '../container';
import { authenticate } from '../middleware/auth';
import { singleImageUpload } from '../middleware/upload';
import { validate } from '../middleware/validate';
import { askSchema, speakSchema } from '../validators/assistant.validator';

/** /assistant: typed and spoken questions and text to speech. */
export function assistantRoutes({ services }: Container): Router {
  const router = Router();
  const c = createAssistantController(services.assistant);
  router.use(authenticate);

  router.post('/ask', validate(askSchema), c.ask);
  router.post('/voice', singleImageUpload, c.voice); // multipart: field "file" holds the audio (the uploader is type-agnostic)
  router.post('/speak', validate(speakSchema), c.speak);
  return router;
}
