'use client';

import { ArrowUpRight, Hourglass, MapPin, UserRound } from 'lucide-react';
import Link from 'next/link';
import { RepairTrack } from '@/components/shared/RepairTrack';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useT } from '@/lib/i18n/I18nProvider';
import { customerService } from '@/services/customer';
import type { Appointment } from '@/types';
import { formatDay, formatTime } from '@/utils/format';

/** The customer's one live question: "where is my car and when will it be ready?" */
export function ActiveRepairCard({ appointment }: { appointment: Appointment }) {
  const t = useT();
  const timeline = useLiveQuery(['timeline', appointment.id], () => customerService.timeline(appointment.id));
  const ready = appointment.eta ?? appointment.slotEnd;
  const updated = Boolean(appointment.etaExplanation?.event);
  // Same rule as the visit page: no ready time until the technician's check (or the customer's answer) settles it.
  const waiting = appointment.workState && appointment.workState !== 'SCHEDULED';

  return (
    <section className="rounded-xl border bg-card p-5 sm:p-7" aria-labelledby="active-repair">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">{appointment.vehicle.make} {appointment.vehicle.model}, {appointment.vehicle.registrationNo}</p>
          <h2 id="active-repair" className="mt-1 text-2xl font-semibold sm:text-3xl">{appointment.serviceType}</h2>
        </div>
        <StatusBadge status={appointment.status} className="text-sm" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
        <RepairTrack stage={timeline.data?.stage ?? null} />
        <div className="border-t pt-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <p className="text-sm text-muted-foreground">{t('book.ready')}</p>
          {waiting ? <p className="text-xl font-semibold">{t('review.notConfirmed')}</p> : (
            <>
              <p className="num text-4xl font-semibold" style={{ fontFamily: 'var(--font-display)', fontStretch: '112%' }}>{formatTime(ready)}</p>
              <p className="text-sm text-muted-foreground">{formatDay(ready)}</p>
            </>
          )}
          {updated && <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#b4440a]"><Hourglass className="size-3" aria-hidden />{t('appt.replanned')}</p>}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><UserRound className="size-4" aria-hidden />{appointment.technician?.name ?? t('appt.techTbd')}</span>
          <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" aria-hidden />{appointment.bay?.code ?? t('appt.bayTbd')}</span>
        </p>
        <Button asChild variant="outline" size="sm"><Link href={`/portal/appointments/${appointment.id}`}>{t('appt.seeDetails')} <ArrowUpRight className="size-4" aria-hidden /></Link></Button>
      </div>
    </section>
  );
}
