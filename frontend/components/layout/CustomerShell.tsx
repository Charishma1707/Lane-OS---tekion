'use client';

import { Bell, CarFront, ClipboardList, House, Plus, Sparkles, Users, Wrench } from 'lucide-react';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';
import { useT } from '@/lib/i18n/I18nProvider';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { customerService } from '@/services/customer';
import { Button } from '@/components/ui/button';
import { TopBar } from './TopBar';
import { UserMenu } from './UserMenu';

const NAV = [
  { href: '/portal', label: 'portal.dashboard', icon: House, exact: true },
  { href: '/portal/assistant', label: 'portal.assistant', icon: Sparkles },
  { href: '/portal/vehicles', label: 'portal.vehicles', icon: CarFront },
  { href: '/portal/services', label: 'portal.services', icon: ClipboardList },
  { href: '/portal/appointments', label: 'portal.appointments', icon: Wrench },
  { href: '/portal/technicians', label: 'portal.technicians', icon: Users },
];

export function CustomerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const t = useT();
  const notifications = useLiveQuery(['notifications'], customerService.notifications);
  const unread = notifications.data?.meta.unread ?? 0;

  const items = NAV.map(({ href, label, icon, exact }) => ({ href, label: t(label), icon, exact }));

  return (
    <div className="min-h-screen">
      <TopBar home="/portal" navId="customer-nav" items={items} actions={<>
        <Link href="/portal/notifications" aria-label={t('portal.notifications')} className="relative grid size-9 place-items-center rounded-full border bg-card"><Bell className="size-4" aria-hidden />{unread > 0 && <span className="num absolute -right-1 -top-1 grid min-w-4 place-items-center rounded-full bg-signal px-1 text-[10px] font-semibold text-white">{unread}</span>}</Link>
        <LanguageSwitcher compact /><ThemeToggle />
        <Button asChild size="sm" className="hidden md:inline-flex"><Link href="/portal/complaint/new"><Plus className="size-4" aria-hidden /><span className="hidden 2xl:inline">{t('portal.reportProblem')}</span><span className="sr-only 2xl:hidden">{t('portal.reportProblem')}</span></Link></Button>
        <UserMenu />
      </>} />
      <main className="mx-auto max-w-6xl px-4 py-8 pb-24 sm:px-6 md:pb-8">{children}</main>
      {pathname !== '/portal/complaint/new' && pathname !== '/portal/assistant' && (
        <Link href="/portal/complaint/new" aria-hidden tabIndex={-1} className="pop fixed bottom-5 right-5 z-40 grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lift transition-[scale] active:scale-95 md:hidden"><Plus className="size-6" /></Link>
      )}
    </div>
  );
}
