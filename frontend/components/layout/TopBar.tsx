'use client';

import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NavPill } from '@/components/motion/NavPill';
import { cn } from '@/lib/utils';
import { Wordmark } from './Wordmark';

export interface TopBarItem { href: string; label: string; icon: LucideIcon; exact?: boolean; badge?: number }

/**
 * The bar across the top of the customer and technician screens: logo, page links, and the buttons on the right.
 * Each part has its own space so nothing sits on top of anything else:
 *  - the logo and the buttons never shrink;
 *  - the page links take what is left, show only icons until the bar is wide (names appear as tooltips), and scroll
 *    sideways instead of spilling over the buttons if a long language still does not fit;
 *  - on phones a second row holds the links, scrolling sideways.
 */
export function TopBar({ home, items, navId, actions }: { home: string; items: TopBarItem[]; navId: string; actions: React.ReactNode }) {
  const pathname = usePathname();
  const isActive = ({ href, exact }: TopBarItem) => (exact ? pathname === href : pathname.startsWith(href));

  return (
    <header className="sticky top-0 z-30 border-b bg-background/75 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
        <div className="shrink-0"><Wordmark href={home} /></div>
        <nav aria-label="Main" className="ml-1 hidden min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] md:flex [&::-webkit-scrollbar]:hidden">
          {items.map((item) => {
            const active = isActive(item);
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} title={item.label} aria-label={item.badge ? `${item.label} (${item.badge})` : item.label} aria-current={active ? 'page' : undefined}
                className={cn('relative isolate flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground', active && 'font-medium text-foreground')}>
                {active && <NavPill id={navId} />}
                <Icon className="size-4" aria-hidden /><span className="hidden xl:inline">{item.label}</span>
                {!!item.badge && <span className="num ml-0.5 grid min-w-5 place-items-center rounded-full bg-signal px-1 text-[11px] font-semibold text-white">{item.badge}</span>}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>
      </div>
      <nav aria-label="Main (mobile)" className="flex gap-1 overflow-x-auto border-t px-3 py-1.5 md:hidden">
        {items.map((item) => (
          <Link key={item.href} href={item.href} className={cn('shrink-0 rounded-md px-3 py-1.5 text-sm text-muted-foreground', isActive(item) && 'bg-card font-medium text-foreground')}>{item.label}</Link>
        ))}
      </nav>
    </header>
  );
}
