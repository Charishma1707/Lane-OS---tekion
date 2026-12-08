/** Errors we raise on purpose. The error middleware turns them into consistent JSON responses. */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', details?: unknown) {
    super(400, 'BAD_REQUEST', message, details);
  }
}

export class ValidationError extends AppError {
  constructor(details: unknown, message = 'Please check the details you entered.') {
    super(422, 'VALIDATION_ERROR', message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to do this') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends AppError {
  constructor(entity = 'Resource') {
    super(404, 'NOT_FOUND', `${entity} not found`);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflict', details?: unknown) {
    super(409, 'CONFLICT', message, details);
  }
}

export class UpstreamError extends AppError {
  constructor(message = 'Upstream service failed', details?: unknown) {
    super(502, 'UPSTREAM_ERROR', message, details);
  }
}

/** Login or API use before the email address was confirmed. The app sends the person to the code screen. */
export class EmailNotVerifiedError extends AppError {
  constructor(email: string) {
    super(403, 'EMAIL_NOT_VERIFIED', 'Please verify your email address to continue.', { email });
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = 'Too many attempts. Please wait a moment and try again.') {
    super(429, 'TOO_MANY_REQUESTS', message);
  }
}
