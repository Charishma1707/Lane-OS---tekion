import cors from 'cors';
import express, { type Express } from 'express';
import path from 'node:path';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { buildContainer, type Container } from './container';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { buildRouter } from './routes';

/** Builds the Express app around a container of services (one is built when none is given). */
export function createApp(container: Container = buildContainer()): Express {
  const app = express();

  // Images are served cross-origin to the frontend, so relax helmet's same-origin resource policy.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: env.CORS_ORIGINS.split(',').map((o) => o.trim()), credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  if (env.NODE_ENV !== 'test') app.use(morgan('dev'));

  // Uploaded photos, documents and audio. Filenames are random UUIDs, so URLs are unguessable.
  // The website (another origin) previews PDFs in a frame, so for this route only, allow framing by our own front end.
  const websites = env.CORS_ORIGINS.split(',').map((o) => o.trim()).join(' ');
  app.use('/uploads', (_req, res, next) => {
    res.removeHeader('X-Frame-Options');
    res.setHeader('Content-Security-Policy', `default-src 'none'; img-src 'self'; frame-ancestors 'self' ${websites}`);
    next();
  }, express.static(path.resolve(env.UPLOAD_DIR)));
  app.use(buildRouter(container));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
