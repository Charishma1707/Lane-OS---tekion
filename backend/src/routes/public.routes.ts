/** Public, read-only website content. No sign-in needed: this is what the landing page shows. */
import { Router } from 'express';
import { z } from 'zod';
import { LANGUAGES, type AppLanguage } from '../config/languages';
import type { Container } from '../container';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';

const langQuery = z.object({ lang: z.enum(LANGUAGES).default('en') });

/** /public: website content (services, FAQs, testimonials), no sign-in needed. */
export function publicRoutes({ services }: Container): Router {
  const router = Router();
  const lang = (query: unknown) => (query as { lang: AppLanguage }).lang;
  router.use(validate(langQuery, 'query'));
  router.use((_req, res, next) => { res.set('Cache-Control', 'public, max-age=60'); next(); }); // content changes rarely

  router.get('/services', asyncHandler(async (req, res) => { res.json({ data: await services.content.services(lang(req.query)) }); }));
  router.get('/skills', asyncHandler(async (req, res) => { res.json({ data: await services.content.skills(lang(req.query)) }); }));
  router.get('/faqs', asyncHandler(async (req, res) => { res.json({ data: await services.content.faqs(lang(req.query)) }); }));
  router.get('/testimonials', asyncHandler(async (req, res) => { res.json({ data: await services.content.testimonials(lang(req.query)) }); }));
  return router;
}
