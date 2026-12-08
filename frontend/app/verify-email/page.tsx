'use client';

import { useMutation } from '@tanstack/react-query';
import { Loader2, MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AuthShell } from '@/components/auth/AuthShell';
import { OtpInput } from '@/components/auth/OtpInput';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n/I18nProvider';
import { authService } from '@/services/auth';
import { homePathFor, useAuthStore } from '@/store/auth';

const COOLDOWN = 60;

function VerifyForm() {
  const t = useT();
  const router = useRouter();
  const email = useSearchParams().get('email') ?? '';
  const login = useAuthStore((s) => s.login);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(COOLDOWN);

  useEffect(() => { if (wait <= 0) return; const id = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(id); }, [wait]);

  const verify = useMutation({
    mutationFn: () => authService.verifyEmail(email, code),
    onSuccess: ({ token, user }) => { login(token, user); router.replace(homePathFor(user.role)); },
    onError: (e: Error) => { toast.error(e.message); setCode(''); },
  });
  const resend = useMutation({
    mutationFn: () => authService.resendCode(email),
    onSuccess: () => { toast.success(t('auth.codeSent')); setWait(COOLDOWN); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <AuthShell title={t('auth.verifyTitle')} subtitle={t('auth.verifySubtitle', { email })}
      footer={<Link href="/register" className="hover:text-foreground hover:underline">{t('auth.wrongEmail')}</Link>}>
      <div className="mb-6 grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary"><MailCheck className="size-7" aria-hidden /></div>
      <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); if (code.length === 6) verify.mutate(); }}>
        <OtpInput value={code} onChange={setCode} disabled={verify.isPending} error={verify.isError} />
        <Button type="submit" size="lg" className="h-11 w-full rounded-lg" disabled={code.length < 6 || verify.isPending}>
          {verify.isPending ? <><Loader2 className="size-4 animate-spin" />{t('auth.verifying')}</> : t('auth.verifyBtn')}
        </Button>
        <button type="button" disabled={wait > 0 || resend.isPending} onClick={() => resend.mutate()}
          className="block w-full text-center text-sm text-primary disabled:text-muted-foreground">
          {wait > 0 ? t('auth.resendIn', { s: wait }) : t('auth.resend')}
        </button>
      </form>
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return <Suspense fallback={null}><VerifyForm /></Suspense>;
}
