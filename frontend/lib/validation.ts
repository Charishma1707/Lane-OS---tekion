import { z } from 'zod';

type T = (key: string, vars?: Record<string, string | number>) => string;
const thisYear = new Date().getFullYear();

/** Form rules for sign in, sign up and invitations. Messages are translated, so they build from `t`. */
export function authSchemas(t: T) {
  const email = z.string().trim().toLowerCase().email(t('auth.errors.email'));
  const password = z.string().min(8, t('auth.errors.password')).regex(/[A-Za-z]/, t('auth.errors.password')).regex(/\d/, t('auth.errors.password'));
  return {
    login: z.object({ email, password: z.string().min(1, t('common.required')) }),
    account: z.object({
      language: z.string(),
      name: z.string().trim().min(2, t('auth.errors.name')),
      email,
      phone: z.string().trim().regex(/^(\+91[\s-]?)?[6-9]\d{9}$/, t('auth.errors.mobile')),
      password,
      confirmPassword: z.string(),
    }).refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: t('auth.errors.match') }),
    vehicle: z.object({
      registrationNo: z.string().trim().toUpperCase().regex(/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/, t('auth.errors.vehicle')),
      make: z.string().trim().min(2, t('auth.errors.make')),
      model: z.string().trim().min(1, t('auth.errors.model')),
      year: z.coerce.number().int().min(1990, t('auth.errors.year')).max(thisYear + 1, t('auth.errors.year')),
      agree: z.boolean().refine((v) => v, t('auth.errors.agree')),
    }),
    invite: z.object({ password, confirmPassword: z.string() })
      .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: t('auth.errors.match') }),
  };
}
