import type { Request, Response } from 'express';
import { LANGUAGES } from '../config/languages';
import { BadRequestError } from '../errors/AppError';
import { currentUser } from './helpers';
import { singleFile } from '../middleware/upload';
import type { AssistantService } from '../services/assistant.service';
import { parseVoiceHistory, parseVoiceTopic } from '../validators/assistant.validator';

export function createAssistantController(assistant: AssistantService) {
  return {
    ask: async (req: Request, res: Response) => {
      res.json({ data: await assistant.ask(req.body.message, req.body.language, currentUser(req), req.body.history, req.body.topic) });
    },
    voice: async (req: Request, res: Response) => {
      const audio = singleFile(req);
      if (!audio) throw new BadRequestError('Attach the recording as the "file" field');
      const language = (LANGUAGES as readonly string[]).includes(req.body?.language) ? req.body.language : undefined;
      res.json({ data: await assistant.askByVoice(audio, language, currentUser(req), parseVoiceHistory(req.body?.history), parseVoiceTopic(req.body?.topic)) });
    },
    speak: async (req: Request, res: Response) => {
      res.json({ data: await assistant.speak(req.body.text, req.body.language) });
    },
  };
}
