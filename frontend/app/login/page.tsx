'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Loader2, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { AuthField } from '@/components/auth/AuthField';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { demoLoginEnabled } from '@/lib/demo';
import { googleEnabled, startGoogleSignIn } from '@/lib/google';
import { useT } from '@/lib/i18n/I18nProvider';
import { authSchemas } from '@/lib/validation';
import { authService } from '@/services/auth';
import { homePathFor, useAuthStore } from '@/store/auth';

/** Public demo account, shown only outside production builds or when NEXT_PUBLIC_DEMO_LOGIN=true. */
const SHOW_DEMO = demoLoginEnabled();

export default function LoginPage() {
  const t = useT();
  const router = useRouter();
  const { user, hydrated, login } = useAuthStore();
  const schema = useMemo(() => authSchemas(t).login, [t]);
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  useEffect(() => { if (hydrated && user) router.replace(homePathFor(user.role)); }, [hydrated, user, router]);

  const signIn = useMutation({
    mutationFn: (v: { email: string; password: string }) => authService.login(v.email, v.password),
    onSuccess: ({ token, user }) => { login(token, user); router.replace(homePathFor(user.role)); },
    onError: (error: Error, v) => {
      if (error instanceof ApiError && error.code === 'EMAIL_NOT_VERIFIED') router.push(`/verify-email?email=${encodeURIComponent(v.email)}`);
      else toast.error(error.message);
    },
  });

  const { errors } = form.formState;
  return (
    <AuthShell tab="login" title={t('auth.welcomeBack')} subtitle={t('auth.signInSubtitle')}
      footer={<>{t('auth.noAccount')} <Link className="font-medium text-primary hover:underline" href="/register">{t('auth.signUp')}</Link></>}>
      <form className="space-y-5" noValidate onSubmit={form.handleSubmit((v) => signIn.mutate(v))}>
        <AuthField label={t('auth.email')} type="email" autoComplete="email" error={errors.email?.message} {...form.register('email')} />
        <AuthField label={t('auth.password')} type="password" autoComplete="current-password" error={errors.password?.message} {...form.register('password')} />
        <div className="-mt-2 text-right"><Link href="/forgot-password" className="text-sm text-primary hover:underline">{t('auth.forgot')}</Link></div>
        <Button type="submit" size="lg" className="h-11 w-full rounded-lg" disabled={signIn.isPending}>
          {signIn.isPending ? <><Loader2 className="size-4 animate-spin" />{t('auth.signingIn')}</> : t('auth.signIn')}
        </Button>
      </form>
      {googleEnabled && (
        <Button type="button" variant="outline" size="lg" className="mt-3 h-11 w-full rounded-lg" onClick={startGoogleSignIn}>
          {t('auth.google')}
        </Button>
      )}
      {SHOW_DEMO && (
        <div className="mt-6 rounded-xl border border-dashed p-4">
          <p className="flex items-center gap-2 text-sm font-medium"><Sparkles className="size-4 text-primary" />{t('auth.demo')}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('auth.demoHint')}</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[['Customer', 'customer@laneos.dev'], ['Technician', 'technician@laneos.dev'], ['Admin', 'admin@laneos.dev']].map(([label, email]) => (
              <Button key={email} type="button" variant="outline" size="sm" disabled={signIn.isPending} onClick={() => signIn.mutate({ email, password: 'Laneos@123' })}>{label}</Button>
            ))}
          </div>
        </div>
      )}
    </AuthShell>
  );
}
