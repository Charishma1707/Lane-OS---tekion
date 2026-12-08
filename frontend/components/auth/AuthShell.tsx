'use client';

import { motion } from 'framer-motion';
import Link from 'next/link';
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher';
import { Logo } from '@/components/layout/Logo';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';

/**
 * Split-screen layout used by every sign-in screen: a dark photo of a car on the left and a glass panel on the right.
 * `tab` shows the Sign in / Sign up switch; leave it out for single-purpose pages such as email verification.
 */
export function AuthShell({ tab, title, subtitle, children, footer }: {
  tab?: 'login' | 'register'; title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode;
}) {
  const t = useT();
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[1.1fr_1fr]">
      {/* scene */}
      <aside className="relative hidden overflow-hidden bg-navy text-white lg:flex lg:flex-col lg:justify-between lg:p-10">
        {/* eslint-disable-next-line @next/next/no-img-element -- a 35 KB photo that needs no resizing */}
        <img src="/auth-mechanic.jpg" alt="" className="absolute inset-0 size-full object-cover object-[62%_35%]" />
        {/* keeps the logo and the tagline readable over the photo */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/5 to-black/85" />
        <div className="dark relative"><Logo /></div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>{t('auth.tagline1')}<br /><span className="text-ice">{t('auth.tagline2')}</span></h2>
        </div>
      </aside>

      {/* form */}
      <main className="relative flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <div className="lg:hidden"><Logo /></div>
          <Link href="/" className="hidden text-sm text-muted-foreground hover:text-foreground lg:block">← {t('nav.home')}</Link>
          <div className="flex items-center gap-2"><LanguageSwitcher /><ThemeToggle /></div>
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          {tab && (
            <div className="mb-8 flex gap-6 text-xl font-medium" role="tablist">
              {([['login', '/login', t('auth.signIn')], ['register', '/register', t('auth.signUp')]] as const).map(([key, href, label]) => (
                <Link key={key} href={href} role="tab" aria-selected={tab === key}
                  className={cn('relative pb-2 transition-colors', tab === key ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}>
                  {label}
                  {tab === key && <motion.span layoutId="auth-tab" className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary" />}
                </Link>
              ))}
            </div>
          )}
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {subtitle && <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>}
            <div className="mt-7">{children}</div>
          </motion.div>
          {footer && <div className="mt-8 text-center text-sm text-muted-foreground">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
