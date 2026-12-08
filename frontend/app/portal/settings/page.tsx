'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { AuthField } from '@/components/auth/AuthField';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { LANGUAGES } from '@/lib/i18n/languages';
import { cn } from '@/lib/utils';
import { authService } from '@/services/auth';
import { useAuthStore } from '@/store/auth';

/** Settings: language for the whole website and the assistant, light/dark appearance, and basic profile details. */
export default function SettingsPage() {
  const { t, lang, setLang } = useI18n();
  const { theme, setTheme } = useTheme();
  const { token, user, login } = useAuthStore();

  const schema = z.object({
    name: z.string().trim().min(2, t('auth.errors.name')),
    phone: z.string().trim().regex(/^(\+91[\s-]?)?[6-9]\d{9}$/, t('auth.errors.mobile')),
  });
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { name: user?.name ?? '', phone: (user?.phone ?? '').replace(/^\+91\s?/, '') } });
  const save = useMutation({
    mutationFn: (v: { name: string; phone: string }) => authService.updateProfile(v),
    onSuccess: (updated) => { if (token) login(token, { ...user!, ...updated }); toast.success(t('common.saved')); },
    onError: (e: Error) => toast.error(e.message),
  });
  const { errors } = form.formState;

  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <header><h1 className="text-3xl font-semibold tracking-tight">{t('settings.title')}</h1><p className="mt-1 text-muted-foreground">{t('settings.subtitle')}</p></header>

      <section aria-labelledby="lang-h" className="rounded-2xl border bg-card p-6">
        <h2 id="lang-h" className="text-lg font-semibold">{t('settings.language')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('settings.languageText')}</p>
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
          {LANGUAGES.map((l) => {
            const active = l.code === lang;
            return (
              <button key={l.code} onClick={() => { setLang(l.code); toast.success(t('settings.saved')); }} aria-pressed={active} lang={l.code}
                className={cn('relative rounded-xl border px-3 py-3 text-left transition-all hover:border-primary/60', active ? 'border-primary bg-primary/10' : 'bg-background')}>
                <span className="block font-medium">{l.native}</span><span className="text-xs text-muted-foreground">{l.name}</span>
                {active && <Check className="absolute right-2 top-2 size-4 text-primary" aria-hidden />}
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="look-h" className="rounded-2xl border bg-card p-6">
        <h2 id="look-h" className="text-lg font-semibold">{t('settings.appearance')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('settings.appearanceText')}</p>
        <div className="mt-5 grid grid-cols-3 gap-2">
          {([['light', Sun, t('common.light')], ['dark', Moon, t('common.dark')], ['system', Monitor, t('common.system')]] as const).map(([value, Icon, label]) => (
            <button key={value} onClick={() => setTheme(value)} aria-pressed={theme === value}
              className={cn('flex flex-col items-center gap-2 rounded-xl border px-3 py-4 text-sm transition-all hover:border-primary/60', theme === value ? 'border-primary bg-primary/10 font-medium' : 'bg-background')}>
              <Icon className="size-5" aria-hidden />{label}
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="profile-h" className="rounded-2xl border bg-card p-6">
        <h2 id="profile-h" className="text-lg font-semibold">{t('settings.profile')}</h2>
        <form className="mt-5 grid gap-5 sm:grid-cols-2" noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))}>
          <AuthField label={t('settings.name')} error={errors.name?.message} {...form.register('name')} />
          <AuthField label={t('settings.mobile')} type="tel" error={errors.phone?.message} {...form.register('phone')} />
          <div className="sm:col-span-2"><Button type="submit" disabled={save.isPending}>{t('common.save')}</Button></div>
        </form>
      </section>
    </div>
  );
}
