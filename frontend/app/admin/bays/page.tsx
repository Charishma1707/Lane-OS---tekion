'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { awayLabel, awayState, DaysAway, movedSummary } from '@/components/dealer/DaysAway';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { cn } from '@/lib/utils';
import { dealerService } from '@/services/dealer';
import type { Bay } from '@/types';
import { formatTime } from '@/utils/format';

const TONE = { FREE: 'border-ok/50', BOOKED: 'border-primary', MAINTENANCE: 'border-amber bg-amber/10' };

export default function BaysPage() {
  const client = useQueryClient();
  const bays = useLiveQuery(['bays'], dealerService.bays);
  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string; status: Bay['status']; from?: string; until?: string }) => dealerService.updateBay(id, body),
    onSuccess: (result, body) => {
      client.invalidateQueries({ queryKey: ['bays'] }); client.invalidateQueries({ queryKey: ['summary'] });
      if (body.status === 'MAINTENANCE') toast.success(`Maintenance saved. ${movedSummary(result.replanned)}`);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const sorted = [...(bays.data ?? [])].sort((a, b) => Number(a.code.replace(/\D/g, '')) - Number(b.code.replace(/\D/g, '')));

  return (
    <>
      <PageHeader title="Service bays" description="Set maintenance days for a bay. Visits booked in it on those days get another bay or the next free time." />
      {bays.isLoading && <Skeleton className="h-64 w-full" />}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {sorted.map((bay) => {
          const away = awayState(bay.maintenanceFrom, bay.maintenanceUntil);
          const outNow = away === 'NOW' || (bay.status === 'MAINTENANCE' && !bay.maintenanceUntil);
          return (
          <li key={bay.id} className={cn('rounded-lg border-2 bg-card p-4', TONE[outNow ? 'MAINTENANCE' : bay.appointments.length ? 'BOOKED' : 'FREE'])}>
            <div className="flex items-start justify-between gap-2">
              <div><p className="font-semibold" style={{ fontFamily: 'var(--font-display)', fontStretch: '110%' }}>{bay.code}</p><p className="text-xs text-muted-foreground">{bay.kind.toLowerCase()}</p></div>
              {outNow
                ? <span className="rounded-full bg-amber/20 px-2 py-0.5 text-xs font-medium">Maintenance{bay.maintenanceUntil ? ` until ${awayLabel(bay.maintenanceUntil, bay.maintenanceUntil)}` : ''}</span>
                : <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', bay.appointments.length ? 'bg-primary/15' : 'bg-ok/15')}>{bay.appointments.length ? 'Booked today' : 'Free today'}</span>}
            </div>
            {away === 'LATER' && <p className="mt-2 text-xs text-muted-foreground">Maintenance {awayLabel(bay.maintenanceFrom!, bay.maintenanceUntil!)}</p>}
            <div className="mt-3">
              {away || outNow
                ? <Button size="sm" variant="outline" disabled={update.isPending} onClick={() => update.mutate({ id: bay.id, status: 'FREE' })}>Back in service</Button>
                : <DaysAway id={bay.id} what={bay.code} action="Set maintenance" busy={update.isPending} onSave={(from, until) => update.mutate({ id: bay.id, status: 'MAINTENANCE', from, until })} />}
            </div>
            <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
              {bay.appointments.slice(0, 3).map((a) => <li key={a.id} className="num flex justify-between"><span className="truncate pr-2">{a.serviceType}</span><span>{formatTime(a.slotStart)}</span></li>)}
              {bay.appointments.length === 0 && <li>No jobs today</li>}
            </ul>
          </li>
          );
        })}
      </ul>
    </>
  );
}
