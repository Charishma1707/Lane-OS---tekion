'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { AuthField } from '@/components/auth/AuthField';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n/I18nProvider';
import { authSchemas } from '@/lib/validation';
import { authService } from '@/services/auth';
import { homePathFor, useAuthStore } from '@/store/auth';

/** Where an invited technician or walk-in customer sets their password. The link comes from an email. */
function InviteForm() {
  const t = useT();
  const router = useRouter();
  const token = useSearchParams().get('token') ?? '';
  const login = useAuthStore((s) => s.login);
  const invite = useQuery({ queryKey: ['invite', token], queryFn: () => authService.previewInvite(token), enabled: !!token, retry: false });
  const schema = useMemo(() => authSchemas(t).invite, [t]);
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { password: '', confirmPassword: '' } });
  const accept = useMutation({
    mutationFn: (v: { password: string; confirmPassword: string }) => authService.acceptInvite(token, v.password, v.confirmPassword),
    onSuccess: ({ token: jwt, user }) => { login(jwt, user); router.replace(homePathFor(user.role)); },
    onError: (e: Error) => toast.error(e.message),
  });
  const { errors } = form.formState;

  if (!token || invite.isError) {
    return <AuthShell title={t('auth.inviteTitle')}><p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm">{t('auth.inviteExpired')}</p></AuthShell>;
  }
  return (
    <AuthShell title={t('auth.inviteTitle')} subtitle={invite.data
      ? t(invite.data.role === 'CUSTOMER' ? 'auth.inviteSubtitleCustomer' : 'auth.inviteSubtitle', { name: invite.data.name })
      : t('common.loading')}>
      <form className="space-y-5" noValidate onSubmit={form.handleSubmit((v) => accept.mutate(v))}>
        <AuthField label={t('auth.password')} type="password" autoComplete="new-password" error={errors.password?.message} {...form.register('password')} />
        <AuthField label={t('auth.confirmPassword')} type="password" autoComplete="new-password" error={errors.confirmPassword?.message} {...form.register('confirmPassword')} />
        <Button type="submit" size="lg" className="h-11 w-full rounded-lg" disabled={accept.isPending || !invite.data}>
          {accept.isPending ? <Loader2 className="size-4 animate-spin" /> : t('auth.inviteBtn')}
        </Button>
      </form>
    </AuthShell>
  );
}

export default function AcceptInvitePage() {
  return <Suspense fallback={null}><InviteForm /></Suspense>;
}
