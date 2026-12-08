'use client';

import { Bell, CarFront, Plus } from 'lucide-react';
import Link from 'next/link';
import { CountUp } from '@/components/motion/CountUp';
import { ActiveRepairCard } from '@/components/customer/ActiveRepairCard';
import { DueSoonCard } from '@/components/customer/DueSoonCard';
import { EmptyState, LaneDivider } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useT } from '@/lib/i18n/I18nProvider';
import { customerService } from '@/services/customer';
import { followUpService } from '@/services/followUps';
import { useAuthStore } from '@/store/auth';
import type { Appointment } from '@/types';
import { formatMonthYear, timeAgo } from '@/utils/format';

const ACTIVE: Appointment['status'][] = ['IN_PROGRESS', 'DELAYED', 'CONFIRMED', 'PENDING'];

/** The repair that matters now: in progress first, then delayed, then the next confirmed slot. */
function pickActive(appointments: Appointment[]): Appointment | undefined {
  return [...appointments]
    .filter((a) => ACTIVE.includes(a.status))
    .sort((a, b) => ACTIVE.indexOf(a.status) - ACTIVE.indexOf(b.status) || +new Date(a.slotStart) - +new Date(b.slotStart))[0];
}

export default function CustomerHome() {
  const t = useT();
  const user = useAuthStore((s) => s.user);
  const checks = useLiveQuery(['follow-ups-mine'], followUpService.mine);
  const appointments = useLiveQuery(['appointments'], () => customerService.appointments());
  const notifications = useLiveQuery(['notifications'], customerService.notifications);
  const vehicles = useLiveQuery(['vehicles'], customerService.vehicles, false);
  const active = appointments.data ? pickActive(appointments.data) : undefined;

  return (
    <div className="space-y-8">
      <section className="grain relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy via-deep to-steel p-6 text-white shadow-lift sm:p-8">
        <div className="float-slow pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-sky-brand/30 blur-3xl" aria-hidden />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-3xl font-semibold sm:text-4xl">Hi {user?.name.split(' ')[0]}</h1>
            <Link href="/portal/complaint/new" className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-navy transition-[scale,box-shadow] hover:shadow-[0_10px_30px_-8px_rgba(189,216,233,0.7)] active:scale-95">
              <Plus className="size-4" aria-hidden />{t('portal.reportProblem')}
            </Link>
          </div>
          <dl className="flex gap-3">
            {([['home.cars', vehicles.data?.length], ['home.visits', appointments.data?.filter((a) => ACTIVE.includes(a.status)).length], ['home.unread', notifications.data?.meta.unread]] as const).map(([key, value]) => (
              <div key={key} className="min-w-24 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur transition-[translate] duration-300 hover:-translate-y-1">
                <dd className="num text-3xl font-semibold">{value === undefined ? <span className="inline-block h-8 w-8 animate-pulse rounded-md bg-white/20" /> : <CountUp value={value} />}</dd>
                <dt className="mt-1 text-xs text-ice">{t(key)}</dt>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {checks.data?.map((c) => (
        <section key={c.appointmentId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-amber bg-card p-4">
          <p className="text-sm font-medium">{t('followUp.home', { vehicle: c.vehicle, service: c.service })}</p>
          <Button asChild size="sm"><Link href={`/portal/appointments/${c.appointmentId}`}>{t('followUp.answer')}</Link></Button>
        </section>
      ))}

      <DueSoonCard />

      {appointments.isLoading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : active ? (
        <ActiveRepairCard appointment={active} />
      ) : (
        <EmptyState
          title="No repair in progress"
          hint="Describe what is wrong in words, a voice note or photos, and we will diagnose it and book the earliest slot."
          action={<Button asChild><Link href="/portal/complaint/new">Report a problem</Link></Button>}
        />
      )}

      <LaneDivider />

      <div className="grid gap-10 lg:grid-cols-2">
        <section aria-labelledby="updates">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="updates" className="flex items-center gap-2 text-xl font-semibold"><Bell className="size-5" aria-hidden />Latest updates</h2>
            <Link href="/portal/notifications" className="text-sm text-primary underline underline-offset-4">All updates</Link>
          </div>
          <ul className="stagger divide-y overflow-hidden rounded-2xl border bg-card shadow-soft">
            {(notifications.data?.data ?? []).slice(0, 5).map((n) => (
              <li key={n.id} className="px-4 py-3">
                <p className="flex items-center gap-2 text-sm font-medium">{!n.readAt && <span className="size-2 rounded-full bg-signal" aria-label="Unread" />}{n.title}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">{n.body}</p>
                <p className="mt-1 text-xs text-muted-foreground">{timeAgo(n.createdAt)}</p>
              </li>
            ))}
            {notifications.data?.data.length === 0 && <li className="px-4 py-6 text-sm text-muted-foreground">Updates about your repairs will appear here.</li>}
          </ul>
        </section>

        <section aria-labelledby="cars">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="cars" className="flex items-center gap-2 text-xl font-semibold"><CarFront className="size-5" aria-hidden />My cars</h2>
            <Link href="/portal/vehicles" className="text-sm text-primary underline underline-offset-4">Manage</Link>
          </div>
          <ul className="stagger divide-y overflow-hidden rounded-2xl border bg-card shadow-soft">
            {(vehicles.data ?? []).map((v) => (
              <li key={v.id}>
                <Link href={`/portal/vehicles/${v.id}`} className="flex items-center justify-between gap-3 px-4 py-3 transition-[padding,background-color] duration-300 hover:bg-accent/50 hover:pl-6">
                  <span>
                    <span className="block text-sm font-medium">{v.make} {v.model}</span>
                    <span className="num text-xs text-muted-foreground">{v.registrationNo}, {v.odometerKm.toLocaleString('en-IN')} km</span>
                  </span>
                  {v.warrantyExpires && <span className="text-right text-xs text-muted-foreground">Warranty until<br />{formatMonthYear(v.warrantyExpires)}</span>}
                </Link>
              </li>
            ))}
            {vehicles.data?.length === 0 && <li className="px-4 py-6 text-sm text-muted-foreground">Add your car to start.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}
