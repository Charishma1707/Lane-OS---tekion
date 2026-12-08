'use client';

import { useMutation } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { AuthField } from '@/components/auth/AuthField';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { LANGUAGES, type LangCode } from '@/lib/i18n/languages';
import { cn } from '@/lib/utils';
import { authSchemas } from '@/lib/validation';
import { authService } from '@/services/auth';

interface Values {
  language: string; name: string; email: string; phone: string; password: string; confirmPassword: string;
  registrationNo: string; make: string; model: string; year: string; agree: boolean;
}

/** Sign up in two steps: your account (language first, with a live preview), then your vehicle. */
export default function RegisterPage() {
  const { t, lang, setLang } = useI18n();
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [claimed, setClaimed] = useState(''); // email of a walk-in who was sent a set-password link instead
  const [role, setRole] = useState<'CUSTOMER' | 'TECHNICIAN' | 'ADMIN'>('CUSTOMER');
  const schemas = useMemo(() => authSchemas(t), [t]);
  const form = useForm<Values>({
    mode: 'onTouched', defaultValues: { language: lang, name: '', email: '', phone: '', password: '', confirmPassword: '', registrationNo: '', make: '', model: '', year: '', agree: false },
  });
  const errors = form.formState.errors;
  const err = (field: keyof Values) => errors[field]?.message as string | undefined;

  /** Validate one step with its zod schema and show the messages on the right fields. */
  const validate = (schema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } } }, values: unknown) => {
    const parsed = schema.safeParse(values);
    form.clearErrors();
    if (!parsed.success) {
      parsed.error?.issues.forEach((i) => form.setError(String(i.path[0]) as keyof Values, { message: i.message }));
      return false;
    }
    return true;
  };

  const register = useMutation({
    mutationFn: (v: Values) => authService.register({
      name: v.name, email: v.email, phone: v.phone, password: v.password, confirmPassword: v.confirmPassword, language: v.language,
      vehicle: { registrationNo: v.registrationNo.toUpperCase(), make: v.make, model: v.model, year: Number(v.year) },
    }),
    onSuccess: (result, v) => {
      if (result.inviteSent) return setClaimed(result.email);
      router.push(`/verify-email?email=${encodeURIComponent(v.email)}`);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const next = () => { if (validate(schemas.account, form.getValues())) setStep(2); };
  const submit = form.handleSubmit((values) => { if (validate(schemas.vehicle, values)) register.mutate(values); });
  const chooseLanguage = (code: LangCode) => { form.setValue('language', code); setLang(code); };

  if (claimed) {
    return (
      <AuthShell tab="register" title={t('auth.checkEmailTitle')}
        footer={<Link className="font-medium text-primary hover:underline" href="/login">{t('auth.signIn')}</Link>}>
        <p role="status" className="rounded-lg border bg-card/60 p-4 text-sm">{t('auth.claimSent', { email: claimed })}</p>
      </AuthShell>
    );
  }

  return (
    <AuthShell tab="register" title={t('auth.createAccount')} subtitle={t('auth.createSubtitle')}
      footer={<>{t('auth.haveAccount')} <Link className="font-medium text-primary hover:underline" href="/login">{t('auth.signIn')}</Link></>}>
      <fieldset className="mb-6">
        <legend className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{t('auth.role')}</legend>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {(['CUSTOMER', 'TECHNICIAN', 'ADMIN'] as const).map((r) => (
            <button key={r} type="button" aria-pressed={role === r} onClick={() => setRole(r)}
              className={cn('rounded-lg border px-2 py-2 text-sm transition-all hover:border-primary/60', role === r ? 'border-primary bg-primary/10 font-medium text-foreground' : 'bg-card/60 text-muted-foreground')}>{t(`auth.role.${r}`)}</button>
          ))}
        </div>
      </fieldset>
      {role !== 'CUSTOMER' ? (
        <div className="rounded-lg border bg-card/60 p-4 text-sm" role="status">
          <p className="font-medium">{t(`auth.role.${role}.title`)}</p>
          <p className="mt-1 text-muted-foreground">{t(`auth.role.${role}.body`)}</p>
          <Button asChild className="mt-4 w-full"><Link href="/login">{t('auth.signIn')}</Link></Button>
        </div>
      ) : (
      <>
      <div className="mb-6 flex items-center gap-3 text-xs text-muted-foreground" aria-live="polite">
        <span>{t('auth.step', { n: step, total: 2 })}</span>
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted"><motion.div className="h-full bg-primary" animate={{ width: step === 1 ? '50%' : '100%' }} /></div>
        <span className="font-medium text-foreground">{step === 1 ? t('auth.account') : t('auth.vehicle')}</span>
      </div>
      <form noValidate onSubmit={(e) => { e.preventDefault(); if (step === 2) void submit(); else next(); }}>
        <AnimatePresence mode="wait" initial={false}>
          {step === 1 ? (
            <motion.div key="s1" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
              <fieldset>
                <legend className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{t('auth.language')}</legend>
                <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {LANGUAGES.map((l) => {
                    const active = form.watch('language') === l.code;
                    return (
                      <button key={l.code} type="button" onClick={() => chooseLanguage(l.code)} aria-pressed={active} lang={l.code}
                        className={cn('relative rounded-lg border px-2 py-2 text-sm transition-all hover:border-primary/60', active ? 'border-primary bg-primary/10 font-medium text-foreground' : 'bg-card/60 text-muted-foreground')}>
                        {l.native}{active && <Check className="absolute right-1 top-1 size-3 text-primary" aria-hidden />}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{t('auth.languageHint')}</p>
              </fieldset>
              <AuthField label={t('auth.fullName')} autoComplete="name" error={err('name')} {...form.register('name')} />
              <AuthField label={t('auth.email')} type="email" autoComplete="email" error={err('email')} {...form.register('email')} />
              <AuthField label={t('auth.mobile')} type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" error={err('phone')} {...form.register('phone')} />
              <div className="grid gap-5 sm:grid-cols-2">
                <AuthField label={t('auth.password')} type="password" autoComplete="new-password" error={err('password')} {...form.register('password')} />
                <AuthField label={t('auth.confirmPassword')} type="password" autoComplete="new-password" error={err('confirmPassword')} {...form.register('confirmPassword')} />
              </div>
              <Button type="submit" size="lg" className="h-11 w-full rounded-lg">{t('common.next')}</Button>
            </motion.div>
          ) : (
            <motion.div key="s2" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
              <AuthField label={t('auth.vehicleNumber')} placeholder="MH12AB1234" autoCapitalize="characters" hint={t('auth.vehicleHint')} error={err('registrationNo')} {...form.register('registrationNo')} />
              <div className="grid gap-5 sm:grid-cols-2">
                <AuthField label={t('auth.manufacturer')} placeholder="Toyota" error={err('make')} {...form.register('make')} />
                <AuthField label={t('auth.model')} placeholder="Innova Crysta" error={err('model')} {...form.register('model')} />
              </div>
              <AuthField label={t('auth.year')} type="number" inputMode="numeric" placeholder="2022" error={err('year')} {...form.register('year')} />
              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-muted-foreground">
                <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" {...form.register('agree')} />
                <span>{t('auth.agree')}</span>
              </label>
              {err('agree') && <p role="alert" className="-mt-3 text-xs text-destructive">{err('agree')}</p>}
              <div className="flex gap-3">
                <Button type="button" variant="outline" size="lg" className="h-11 rounded-lg" onClick={() => setStep(1)}>{t('common.back')}</Button>
                <Button type="submit" size="lg" className="h-11 flex-1 rounded-lg" disabled={register.isPending}>
                  {register.isPending ? <><Loader2 className="size-4 animate-spin" />{t('auth.creating')}</> : t('auth.createBtn')}
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
      </>
      )}
    </AuthShell>
  );
}
