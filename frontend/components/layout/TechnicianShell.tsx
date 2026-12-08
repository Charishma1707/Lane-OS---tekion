'use client';

import { Bell, ClipboardList, House, UserRound } from 'lucide-react';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';
import { TopBar } from './TopBar';
import { UserMenu } from './UserMenu';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useT } from '@/lib/i18n/I18nProvider';
import { customerService } from '@/services/customer';

const NAV = [
  { href: '/technician', label: 'tech.dashboard', icon: House, exact: true },
  { href: '/technician/jobs', label: 'tech.jobs', icon: ClipboardList },
  { href: '/technician/profile', label: 'tech.profile', icon: UserRound },
  { href: '/technician/notifications', label: 'tech.notifications', icon: Bell },
];

export function TechnicianShell({ children }: { children: React.ReactNode }) {
  const t = useT();
  const notifications = useLiveQuery(['notifications'], customerService.notifications);
  const unread = notifications.data?.meta.unread ?? 0;

  const items = NAV.map(({ href, label, icon, exact }) => ({ href, label: t(label), icon, exact, badge: href.endsWith('notifications') ? unread : undefined }));

  return (
    <div className="min-h-screen">
      <TopBar home="/technician" navId="tech-nav" items={items} actions={<><LanguageSwitcher compact /><ThemeToggle /><UserMenu /></>} />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
