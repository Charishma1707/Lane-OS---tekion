/** Account API (/auth): sign in, Google, sign up, email codes, passwords and invitations. */
import { api } from '@/lib/api';
import type { User } from '@/types';

export interface AuthResult { token: string; user: User }
export interface RegisterInput {
  name: string; email: string; phone: string; password: string; confirmPassword: string; language: string;
  vehicle: { registrationNo: string; make: string; model: string; year: number };
}

export const authService = {
  login: (email: string, password: string) => api.post<AuthResult>('/auth/login', { email, password }),
  google: (accessToken: string) => api.post<AuthResult>('/auth/google', { accessToken }),
  register: (input: RegisterInput) => api.post<{ email: string; verificationRequired: boolean; inviteSent?: boolean }>('/auth/register', input as unknown as Record<string, unknown>),
  verifyEmail: (email: string, code: string) => api.post<AuthResult>('/auth/verify-email', { email, code }),
  resendCode: (email: string) => api.post<{ sent: boolean }>('/auth/resend-code', { email }),
  forgotPassword: (email: string) => api.post<{ sent: boolean }>('/auth/forgot-password', { email }),
  resetPassword: (input: { email: string; code: string; password: string; confirmPassword: string }) => api.post<AuthResult>('/auth/reset-password', input),
  previewInvite: (token: string) => api.get<{ name: string; email: string; role: string }>(`/auth/invitations/${token}`),
  acceptInvite: (token: string, password: string, confirmPassword: string) => api.post<AuthResult>('/auth/invitations/accept', { token, password, confirmPassword }),
  updateProfile: (input: { name?: string; phone?: string; language?: string }) => api.patch<User>('/auth/me', input),
};
