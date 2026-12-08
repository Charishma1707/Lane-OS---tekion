import { Router } from 'express';
import { createAuthController } from '../controllers/auth.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import type { Container } from '../container';
import { idParamSchema } from '../validators/common.validator';
import {
  acceptInviteSchema, forgotPasswordSchema, googleLoginSchema, inviteTechnicianSchema, resetPasswordSchema, loginSchema, registerSchema, resendCodeSchema, updateProfileSchema, verifyEmailSchema,
} from '../validators/auth.validator';

/** Public: customer sign up and login. Technicians only ever arrive through an invitation. There is no admin signup. */
export function authRoutes({ services }: Container): Router {
  const router = Router();
  const c = createAuthController(services.auth);

  router.post('/register', validate(registerSchema), c.register);
  router.post('/verify-email', validate(verifyEmailSchema), c.verifyEmail);
  router.post('/resend-code', validate(resendCodeSchema), c.resendCode);
  router.post('/login', validate(loginSchema), c.login);
  router.post('/google', validate(googleLoginSchema), c.google);
  router.post('/forgot-password', validate(forgotPasswordSchema), c.forgotPassword);
  router.post('/reset-password', validate(resetPasswordSchema), c.resetPassword);
  router.get('/me', authenticate, c.me);
  router.patch('/me', authenticate, validate(updateProfileSchema), c.updateMe);

  router.get('/invitations/:token', c.previewInvitation);
  router.post('/invitations/accept', validate(acceptInviteSchema), c.acceptInvitation);
  return router;
}

/** Admin-only account management (mounted at /admin). */
export function adminAccountRoutes({ services }: Container): Router {
  const router = Router();
  const c = createAuthController(services.auth);
  router.use(authenticate, requireRole('ADMIN'));
  router.post('/technicians', validate(inviteTechnicianSchema), c.inviteTechnician);
  router.post('/technicians/:userId/resend-invite', (req, _res, next) => { req.params.id = String(req.params.userId); next(); },
    validate(idParamSchema, 'params'), c.resendInvitation);
  return router;
}
