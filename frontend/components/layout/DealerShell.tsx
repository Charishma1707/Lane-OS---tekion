'use client';

import {
  Activity, BarChart3, Bug, CalendarClock, ClipboardCheck, FootprintsIcon, IndianRupee, MessageCircleQuestion, LayoutDashboard, Menu, Package, Truck, Users, Warehouse,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { cn } from '@/lib/utils';
import { dealerService } from '@/services/dealer';
import { NavPill } from '@/components/motion/NavPill';
import { UserMenu } from './UserMenu';
import { Wordmark } from './Wordmark';

const NAV = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard, exact: true },
  { href: '/admin/appointments', label: 'Appointments', icon: CalendarClock },
  { href: '/admin/walk-ins', label: 'Walk-ins', icon: FootprintsIcon },
  { href: '/admin/follow-ups', label: 'Follow-ups', icon: MessageCircleQuestion },
  { href: '/admin/revenue', label: 'Revenue opportunities', icon: IndianRupee },
  { href: '/admin/technicians', label: 'Technicians', icon: Users },
  { href: '/admin/bays', label: 'Service bays', icon: Warehouse },
  { href: '/admin/inventory', label: 'Inventory', icon: Package },
  { href: '/admin/warehouses', label: 'Warehouses', icon: Truck },
  { href: '/admin/approvals', label: 'Approval queue', icon: ClipboardCheck, badge: true },
  { href: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/admin/events', label: 'Event log', icon: Activity },
  { href: '/developer', label: 'Developer view', icon: Bug },
];

function RailNav({ onNavigate, id = 'rail' }: { onNavigate?: () => void; id?: string }) {
  const pathname = usePathname();
  const summary = useLiveQuery(['summary'], dealerService.summary);
  const pending = summary.data?.approvalsPending.total ?? 0;

  return (
    <nav aria-label="Dealer" className="flex flex-col gap-0.5">
      {NAV.map(({ href, label, icon: Icon, exact, badge }) => {
        const active = exact ? pathname === href : pathname.startsWith(href);
        return (
          <Link key={href} href={href} onClick={onNavigate} aria-current={active ? 'page' : undefined}
            className={cn('relative isolate flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-sidebar-muted transition-colors hover:bg-sidebar-border/60 hover:text-sidebar-foreground',
              active && 'font-medium text-white')}>
            {active && <NavPill id={id} className="rounded-xl bg-deep" />}
            <Icon className="size-4" aria-hidden />
            <span className="flex-1">{label}</span>
            {badge && pending > 0 && <span className="num grid min-w-5 place-items-center rounded-full bg-signal px-1 text-[11px] font-semibold text-white">{pending}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export function DealerShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col gap-8 bg-sidebar p-4 text-sidebar-foreground lg:flex">
        <Wordmark inverted href="/admin" className="mt-2 w-fit px-2" />
        <RailNav />
        <div className="mt-auto rounded-md border border-sidebar-border p-3 text-xs text-sidebar-muted">
          <p className="font-medium text-sidebar-foreground">LaneOS Motors Pune</p>
          <p>16 bays, 20 technicians</p>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b bg-background/75 px-4 py-3 backdrop-blur-xl sm:px-6">
          <Button variant="outline" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="size-4" /></Button>
          <Wordmark href="/admin" className="lg:hidden" />
          <div className="ml-auto"><UserMenu /></div>
        </header>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side="left" className="w-64 border-sidebar-border bg-sidebar p-4 text-sidebar-foreground">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <Wordmark inverted className="mb-6 w-fit" />
            <RailNav id="drawer" onNavigate={() => setOpen(false)} />
          </SheetContent>
        </Sheet>
        <main className="px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
