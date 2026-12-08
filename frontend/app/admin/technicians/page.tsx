'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { awayLabel, awayState, DaysAway, movedSummary } from '@/components/dealer/DaysAway';
import { InviteTechnician } from '@/components/dealer/InviteTechnician';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { dealerService } from '@/services/dealer';
import { useAuthStore } from '@/store/auth';
import type { Technician } from '@/types';
import { formatTime, percent } from '@/utils/format';


export default function TechniciansPage() {
  const client = useQueryClient();
  const role = useAuthStore((s) => s.user?.role);
  const canEdit = role === 'ADMIN';
  const technicians = useLiveQuery(['technicians'], dealerService.technicians);
  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string; status: Technician['status']; from?: string; until?: string }) => dealerService.updateTechnician(id, body),
    onSuccess: (result, body) => {
      client.invalidateQueries({ queryKey: ['technicians'] }); client.invalidateQueries({ queryKey: ['summary'] });
      toast.success(body.status === 'ON_LEAVE' ? `Leave saved. ${movedSummary(result.replanned)}` : 'Back on shift');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const resend = useMutation({
    mutationFn: (userId: string) => dealerService.resendInvite(userId),
    onSuccess: () => toast.success('Invitation sent again'),
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <>
      <PageHeader title="Technicians" description="Invite technicians, set their leave, and see today's jobs. Visits booked on leave days are moved to the next free time."
        actions={canEdit ? <InviteTechnician /> : undefined} />
      {technicians.isLoading && <Skeleton className="h-64 w-full" />}
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {technicians.data?.map((t) => (
          <li key={t.id} className="rounded-lg border bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium">{t.name}{t.user?.status === 'INVITED' && <span className="ml-2 rounded-full bg-amber/20 px-2 py-0.5 text-[11px] font-medium text-amber">Invited</span>}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{t.skills.map((s) => s.toLowerCase()).join(', ')}</p>
              </div>
              <LeaveStatus technician={t} />
            </div>
            {canEdit && (
              <div className="mt-3">
                {awayState(t.leaveFrom, t.leaveUntil) || (t.status === 'ON_LEAVE' && !t.leaveUntil)
                  ? <Button size="sm" variant="outline" disabled={update.isPending} onClick={() => update.mutate({ id: t.id, status: 'ON_SHIFT' })}>Back on shift</Button>
                  : <DaysAway id={t.id} what={t.name} action="Set leave" busy={update.isPending} onSave={(from, until) => update.mutate({ id: t.id, status: 'ON_LEAVE', from, until })} />}
              </div>
            )}
            {t.user?.status === 'INVITED' && canEdit && (
              <Button size="sm" variant="outline" className="mt-3" disabled={resend.isPending} onClick={() => resend.mutate(t.user!.id)}>Resend invitation to {t.user.email}</Button>
            )}
            <div className="mt-3">
              <div className="mb-1 flex justify-between text-xs text-muted-foreground"><span>Utilisation</span><span className="num">{percent(t.utilization)}</span></div>
              <Progress value={t.utilization * 100} className="h-1.5" />
            </div>
            <ul className="mt-3 space-y-1 text-xs">
              {t.appointments.slice(0, 3).map((a) => <li key={a.id} className="num flex justify-between text-muted-foreground"><span className="truncate pr-2">{a.serviceType}</span><span>{formatTime(a.slotStart)}</span></li>)}
              {t.appointments.length === 0 && <li className="text-muted-foreground">No jobs today</li>}
              {t.appointments.length > 3 && <li className="text-muted-foreground">+{t.appointments.length - 3} more</li>}
            </ul>
          </li>
        ))}
      </ul>
    </>
  );
}

/** On shift, on leave now, or leave booked for later days. */
function LeaveStatus({ technician: t }: { technician: Technician }) {
  const state = awayState(t.leaveFrom, t.leaveUntil);
  if (state === 'NOW') return <span className="rounded-full bg-amber/20 px-2 py-0.5 text-xs font-medium">On leave until {awayLabel(t.leaveUntil!, t.leaveUntil!)}</span>;
  if (t.status === 'ON_LEAVE' && !t.leaveUntil) return <span className="rounded-full bg-amber/20 px-2 py-0.5 text-xs font-medium">On leave</span>;
  return (
    <span className="text-right text-xs text-muted-foreground">On shift
      {state === 'LATER' && <span className="block">Leave {awayLabel(t.leaveFrom!, t.leaveUntil!)}</span>}
    </span>
  );
}
