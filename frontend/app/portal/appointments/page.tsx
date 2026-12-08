'use client';

import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { customerService } from '@/services/customer';
import { formatDayTime } from '@/utils/format';

export default function AppointmentsPage() {
  const appointments = useLiveQuery(['appointments'], () => customerService.appointments());
  const rows = [...(appointments.data ?? [])].sort((a, b) => +new Date(b.slotStart) - +new Date(a.slotStart));

  return (
    <>
      <PageHeader title="Appointments" description="Every service booking, newest first." actions={<Button asChild><Link href="/portal/complaint/new">Report a problem</Link></Button>} />
      {appointments.isLoading && <Skeleton className="h-48 w-full" />}
      {rows.length === 0 && !appointments.isLoading && <EmptyState title="No appointments yet" hint="Report a problem and we will book the earliest slot." />}
      <ul className="divide-y rounded-lg border bg-card">
        {rows.map((a) => (
          <li key={a.id}>
            <Link href={`/portal/appointments/${a.id}`} className="grid gap-1 px-4 py-3.5 hover:bg-muted/50 sm:grid-cols-[1.4fr_1fr_auto] sm:items-center">
              <span>
                <span className="block font-medium">{a.serviceType}</span>
                <span className="text-sm text-muted-foreground">{a.vehicle.make} {a.vehicle.model}, {a.vehicle.registrationNo}</span>
              </span>
              <span className="num text-sm text-muted-foreground">{formatDayTime(a.slotStart)}</span>
              <StatusBadge status={a.status} workState={a.workState} className="w-fit" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
