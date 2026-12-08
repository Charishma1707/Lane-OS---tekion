import { Prisma } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { MulterError } from 'multer';
import { isProduction } from '../config/env';
import { AppError } from '../errors/AppError';

/** JSON 404 for any route that does not exist. */
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` } });
}

/** Last middleware: maps every error to `{ error: { code, message, details? } }`. */
export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof AppError) {
    res.status(error.statusCode).json({ error: { code: error.code, message: error.message, details: error.details } });
    return;
  }
  if (error instanceof MulterError) {
    // Upload limits are checked before our code runs; say what to change instead of a server error.
    const message = error.code === 'LIMIT_FILE_SIZE'
      ? 'This file is larger than 8 MB. Please choose a smaller one.'
      : 'Too many files. You can add up to 5 photos and one voice note.';
    res.status(400).json({ error: { code: `UPLOAD_${error.code}`, message } });
    return;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const status = error.code === 'P2002' ? 409 : error.code === 'P2025' ? 404 : 400;
    res.status(status).json({ error: { code: `DB_${error.code}`, message: 'Database request failed' } });
    return;
  }
  console.error('Unhandled error:', error);
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: isProduction ? 'Something went wrong' : String((error as Error)?.message) },
  });
}
