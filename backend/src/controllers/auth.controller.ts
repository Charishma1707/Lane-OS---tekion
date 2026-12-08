import { asyncHandler } from '../utils/asyncHandler';
import type { AuthService } from '../services/auth.service';
import { currentUser } from './helpers';

export const createAuthController = (auth: AuthService) => ({
  register: asyncHandler(async (req, res) => {
    res.status(201).json({ data: await auth.register(req.body) });
  }),
  verifyEmail: asyncHandler(async (req, res) => {
    res.json({ data: await auth.verifyEmail(req.body.email, req.body.code) });
  }),
  resendCode: asyncHandler(async (req, res) => {
    res.json({ data: await auth.resendCode(req.body.email) });
  }),
  login: asyncHandler(async (req, res) => {
    res.json({ data: await auth.login(req.body) });
  }),
  google: asyncHandler(async (req, res) => {
    res.json({ data: await auth.loginWithGoogle(req.body.accessToken) });
  }),
  me: asyncHandler(async (req, res) => {
    res.json({ data: await auth.me(currentUser(req).id) });
  }),
  forgotPassword: asyncHandler(async (req, res) => {
    res.json({ data: await auth.forgotPassword(req.body.email) });
  }),
  resetPassword: asyncHandler(async (req, res) => {
    res.json({ data: await auth.resetPassword(req.body.email, req.body.code, req.body.password) });
  }),
  updateMe: asyncHandler(async (req, res) => {
    res.json({ data: await auth.updateProfile(currentUser(req).id, req.body) });
  }),
  previewInvitation: asyncHandler(async (req, res) => {
    res.json({ data: await auth.previewInvitation(String(req.params.token)) });
  }),
  acceptInvitation: asyncHandler(async (req, res) => {
    res.json({ data: await auth.acceptInvitation(req.body.token, req.body.password) });
  }),
  inviteTechnician: asyncHandler(async (req, res) => {
    res.status(201).json({ data: await auth.inviteTechnician(currentUser(req).id, req.body) });
  }),
  resendInvitation: asyncHandler(async (req, res) => {
    res.json({ data: await auth.resendInvitation(currentUser(req).id, String(req.params.id)) });
  }),
});
