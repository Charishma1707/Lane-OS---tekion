import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Lets controllers be plain async functions; rejected promises reach the error middleware. */
export const asyncHandler =
  (handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    handler(req, res, next).catch(next);
  };
