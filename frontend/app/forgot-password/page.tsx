'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { AuthField } from '@/components/auth/AuthField';
import { AuthShell } from '@/components/auth/AuthShell';
import { OtpInput } from '@/components/auth/OtpInput';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n/I18nProvider';
import { authSchemas } from '@/lib/validation';
import { authService } from '@/services/auth';
import { homePathFor, useAuthStore } from '@/store/auth';

/** Two steps: ask for a code by email, then enter the code with a new password. The response never reveals whether an account exists. */
export default function ForgotPasswordPage() {
  const t = useT();
  const router = useRouter();
  const login = useAuthStore((s) => s.login);
  const [email, setEmail] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const schemas = useMemo(() => authSchemas(t), [t]);
  const emailForm = useForm({ resolver: zodResolver(z.object({ email: schemas.login.shape.email })), defaultValues: { email: '' } });
  const passwordForm = useForm({ resolver: zodResolver(schemas.invite), defaultValues: { password: '', confirmPassword: '' } });

  const send = useMutation({
    mutationFn: (v: { email: string }) => authService.forgotPassword(v.email).then(() => v.email),
    onSuccess: (sent) => { setEmail(sent); toast.success(t('auth.codeSentGeneric')); },
    onError: (e: Error) => toast.error(e.message),
  });
  const reset = useMutation({
    mutationFn: (v: { password: string; confirmPassword: string }) => authService.resetPassword({ email: email!, code, ...v }),
    onSuccess: ({ token, user }) => { login(token, user); toast.success(t('auth.resetDone')); router.replace(homePathFor(user.role)); },
    onError: (e: Error) => { toast.error(e.message); setCode(''); },
  });

  const back = <Link href="/login" className="hover:text-foreground hover:underline">{t('auth.backToLogin')}</Link>;
  if (!email) {
    return (
      <AuthShell title={t('auth.forgotTitle')} subtitle={t('auth.forgotSubtitle')} footer={back}>
        <form className="space-y-5" noValidate onSubmit={emailForm.handleSubmit((v) => send.mutate(v))}>
          <AuthField label={t('auth.email')} type="email" autoComplete="email" error={emailForm.formState.errors.email?.message} {...emailForm.register('email')} />
          <Button type="submit" size="lg" className="h-11 w-full rounded-lg" disabled={send.isPending}>{send.isPending ? <><Loader2 className="size-4 animate-spin" />{t('auth.sending')}</> : t('auth.sendCode')}</Button>
        </form>
      </AuthShell>
    );
  }
  const errors = passwordForm.formState.errors;
  return (
    <AuthShell title={t('auth.resetTitle')} subtitle={t('auth.resetSubtitle', { email })} footer={back}>
      <form className="space-y-5" noValidate onSubmit={passwordForm.handleSubmit((v) => code.length === 6 ? reset.mutate(v) : toast.error(t('auth.errors.code')))}>
        <OtpInput value={code} onChange={setCode} disabled={reset.isPending} error={reset.isError} />
        <AuthField label={t('auth.newPassword')} type="password" autoComplete="new-password" error={errors.password?.message} {...passwordForm.register('password')} />
        <AuthField label={t('auth.confirmPassword')} type="password" autoComplete="new-password" error={errors.confirmPassword?.message} {...passwordForm.register('confirmPassword')} />
        <Button type="submit" size="lg" className="h-11 w-full rounded-lg" disabled={reset.isPending}>{reset.isPending ? <><Loader2 className="size-4 animate-spin" />{t('auth.resetting')}</> : t('auth.resetBtn')}</Button>
        <button type="button" className="block w-full text-center text-sm text-primary" onClick={() => send.mutate({ email })}>{t('auth.resend')}</button>
      </form>
    </AuthShell>
  );
}
