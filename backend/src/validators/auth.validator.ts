import { z } from 'zod';
import { LANGUAGES } from '../config/languages';

const currentYear = new Date().getFullYear();

/** At least 8 characters with a letter and a number: strict enough to matter, simple enough to remember. */
export const passwordSchema = z.string()
  .min(8, 'Use at least 8 characters')
  .max(72, 'Use at most 72 characters')
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/\d/, 'Include at least one number');

const email = z.string().trim().toLowerCase().email('Enter a valid email address');
const mobile = z.string().trim().regex(/^(\+91[\s-]?)?[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number');

export const vehicleSchema = z.object({
  registrationNo: z.string().trim().toUpperCase().regex(/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/, 'Use a format like MH12AB1234'),
  make: z.string().trim().min(2, 'Enter the manufacturer').max(40),
  model: z.string().trim().min(1, 'Enter the model').max(40),
  year: z.coerce.number().int().min(1990, 'Enter a valid year').max(currentYear + 1, 'Enter a valid year'),
});

/** What the service desk asks a person who has no account yet. */
export const walkInCustomerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(80),
  email,
  phone: mobile,
  language: z.enum(LANGUAGES).default('en'),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(80),
  email,
  phone: mobile,
  password: passwordSchema,
  confirmPassword: z.string(),
  language: z.enum(LANGUAGES).default('en'),
  city: z.string().trim().min(2).max(60).default('Pune'),
  vehicle: vehicleSchema,
}).refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });

export const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password') });
export const verifyEmailSchema = z.object({ email, code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') });
export const resendCodeSchema = z.object({ email });

export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({
  email,
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'),
  password: passwordSchema,
  confirmPassword: z.string(),
}).refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });

export const acceptInviteSchema = z.object({
  token: z.string().min(20),
  password: passwordSchema,
  confirmPassword: z.string(),
}).refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });

export const inviteTechnicianSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email,
  phone: mobile.optional(),
  skills: z.array(z.string().trim().min(2).max(30)).min(1, 'Choose at least one skill').max(8),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  phone: mobile.optional(),
  language: z.enum(LANGUAGES).optional(),
});

export type VehicleInput = z.infer<typeof vehicleSchema>;
export type WalkInCustomer = z.infer<typeof walkInCustomerSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type InviteTechnicianInput = z.infer<typeof inviteTechnicianSchema>;

export const googleLoginSchema = z.object({ accessToken: z.string().min(20).max(4000) });
