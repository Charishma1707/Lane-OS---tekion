import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';
import { ValidationError } from '../errors/AppError';

type Source = 'body' | 'query' | 'params';

/** Validates and replaces a request part with the parsed (typed, defaulted) value. */
export const validate =
  (schema: ZodTypeAny, source: Source = 'body') =>
  (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[source]);
    // Our own messages are full sentences meant for people; show the first one rather than a general failure.
    const said = result.success ? undefined : result.error.issues.find((issue) => issue.message.endsWith('.'))?.message;
    if (!result.success) return next(new ValidationError(result.error.flatten().fieldErrors, said));
    Object.defineProperty(req, source, { value: result.data, writable: true, configurable: true });
    next();
  };
