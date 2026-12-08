'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MapPin, UserRound } from 'lucide-react';
import { use } from 'react';
import { toast } from 'sonner';
import { FollowUpCheck } from '@/components/customer/FollowUpCheck';
import { RateVisit } from '@/components/customer/RateVisit';
import { RebookVisit } from '@/components/customer/RebookVisit';
import { VisitChange } from '@/components/customer/VisitChange';
import { ExtraParts } from '@/components/shared/ExtraParts';
import { VisitServices } from '@/components/shared/VisitServices';
import { WhyThisPlan } from '@/components/shared/WhyThisPlan';
import { EmptyState } from '@/components/shared/PageHeader';
import { RepairTrack } from '@/components/shared/RepairTrack';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { fileUrl } from '@/lib/api';
import { useT } from '@/lib/i18n/I18nProvider';
import { customerService } from '@/services/customer';
import { reviewService } from '@/services/review';
import { formatDayTime, formatInr, formatTime } from '@/utils/format';

export default function AppointmentTrackingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const client = useQueryClient();
  const t = useT();
  const query = useLiveQuery(['appointment', id], () => customerService.appointment(id));
  const cancel = useMutation({
    mutationFn: () => customerService.cancel(id),
    onSuccess: () => { toast.success(t('appt.cancelled')); client.invalidateQueries({ queryKey: ['appointment', id] }); },
    onError: (error: Error) => toast.error(error.message),
  });

  const answer = useMutation({
    mutationFn: (date?: string) => reviewService.decide(id, date),
    onSuccess: () => { toast.success(t('review.change.saved')); client.invalidateQueries({ queryKey: ['appointment', id] }); },
    onError: (error: Error) => toast.error(error.message),
  });
  const rebook = useMutation({
    mutationFn: (date: string) => reviewService.decide(id, date),
    onSuccess: (result) => {
      toast.success(t(result.workState === 'AWAITING_CUSTOMER' ? 'appt.rebook.offered' : 'appt.rebook.saved'));
      client.invalidateQueries({ queryKey: ['appointment', id] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (query.isLoading) return <Skeleton className="h-96 w-full" />;
  const a = query.data;
  if (!a) return <EmptyState title={t('appt.notFound')} />;
  const ready = a.eta ?? a.slotEnd;
  const canCancel = ['PENDING', 'CONFIRMED', 'DELAYED'].includes(a.status);
  const waiting = a.status !== 'CANCELLED' && a.workState && a.workState !== 'SCHEDULED' ? a.workState : null;
  // Not started yet and nothing waiting for an answer: the customer can move it to another day.
  const canRebook = ['PENDING', 'CONFIRMED', 'DELAYED'].includes(a.status) && new Date(a.slotStart) > new Date() && waiting !== 'AWAITING_CUSTOMER';

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">{a.vehicle.make} {a.vehicle.model}, {a.vehicle.registrationNo}</p>
          <h1 className="mt-1 text-3xl font-semibold">{a.serviceType}</h1>
        </div>
        <StatusBadge status={a.status} workState={a.workState} className="text-sm" />
      </header>

      {waiting === 'AWAITING_CUSTOMER' && a.reviewDetail?.change && (
        <VisitChange change={a.reviewDetail.change} note={a.reviewDetail.note} busy={answer.isPending}
          onAccept={() => answer.mutate(undefined)} onOtherDay={(date) => answer.mutate(date)} />
      )}
      {(waiting === 'AWAITING_REVIEW' || waiting === 'WAITING_FOR_PARTS') && (
        <section className="rounded-xl border-2 border-amber bg-card p-5">
          <h2 className="text-xl font-semibold">{t(`review.state.${waiting}`)}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t(`review.state.${waiting}.text`, { when: formatDayTime(a.slotStart) })}</p>
        </section>
      )}

      {canRebook && <RebookVisit busy={rebook.isPending} onPick={(date) => rebook.mutate(date)} />}

      {a.status !== 'CANCELLED' && <VisitServices appointmentId={id} role="CUSTOMER" open={a.status !== 'COMPLETED'} onChanged={() => client.invalidateQueries({ queryKey: ['appointment', id] })} />}
      {a.status !== 'CANCELLED' && <ExtraParts appointmentId={id} role="CUSTOMER" onChanged={() => client.invalidateQueries({ queryKey: ['appointment', id] })} />}

      {a.followUp && (
        <FollowUpCheck appointmentId={id} service={a.serviceType} status={a.followUp.status} onAnswered={() => client.invalidateQueries({ queryKey: ['follow-ups-mine'] })} />
      )}

      {a.status === 'COMPLETED' && a.technician && (
        <RateVisit appointmentId={id} rating={a.rating ?? null} onRated={() => client.invalidateQueries({ queryKey: ['appointment', id] })} />
      )}

      <section className="rounded-xl border bg-card p-5 sm:p-7" aria-label={t('track.title')}>
        <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
          <RepairTrack stage={a.repair?.stage ?? null} />
          <div className="border-t pt-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <p className="text-sm text-muted-foreground">{t('book.ready')}</p>
            {a.status === 'CANCELLED' ? <p className="text-xl font-semibold">{t('appt.noReadyTime')}</p> : waiting ? <p className="text-xl font-semibold">{t('review.notConfirmed')}</p> : (
              <>
                <p className="num text-4xl font-semibold" style={{ fontFamily: 'var(--font-display)', fontStretch: '112%' }}>{formatTime(ready)}</p>
                <p className="text-sm text-muted-foreground">{formatDayTime(a.slotStart).split(',')[0]}</p>
              </>
            )}
          </div>
        </div>
        <p className="mt-5 flex flex-wrap gap-x-6 gap-y-1 border-t pt-4 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><UserRound className="size-4" aria-hidden />{a.technician?.name ?? t('appt.techTbd')}</span>
          <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" aria-hidden />{a.bay?.code ?? t('appt.bayTbd')}</span>
          <span>{t('book.dropoff')} {formatDayTime(a.slotStart)}</span>
        </p>
      </section>

      <WhyThisPlan reasons={a.planReasons} />

      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="timeline">
          <h2 id="timeline" className="mb-3 text-xl font-semibold">{t('appt.timeline')}</h2>
          <ol className="relative ml-2 space-y-5 border-l-2 border-dashed border-amber pl-6">
            {[...(a.repair?.events ?? [])].reverse().map((event) => (
              <li key={event.id} className="relative">
                <span className="absolute -left-[1.95rem] top-1.5 size-2.5 rounded-full bg-signal" aria-hidden />
                <p className="text-sm font-medium">{t(`track.${event.stage}`)}</p>
                <p className="text-sm text-muted-foreground">{event.note}</p>
                <p className="num mt-0.5 text-xs text-muted-foreground">{formatDayTime(event.createdAt)}</p>
              </li>
            ))}
            {!a.repair?.events.length && <li className="text-sm text-muted-foreground">{t('appt.timelineEmpty')}</li>}
          </ol>
        </section>

        <section aria-labelledby="photos" className="space-y-6">
          <div>
            <h2 id="photos" className="mb-3 text-xl font-semibold">{t('appt.fromWorkshop')}</h2>
            {a.repair?.images.length ? (
              <ul className="grid grid-cols-2 gap-3">
                {a.repair.images.map((image) => (
                  <li key={image.id}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={fileUrl(image.url)} alt={image.caption ?? t('appt.photoAlt')} className="aspect-[4/3] w-full rounded-md border object-cover" />
                    {image.caption && <p className="mt-1 text-xs text-muted-foreground">{image.caption}</p>}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">{t('appt.photosEmpty')}</p>}
          </div>

          {a.invoice && (
            <div>
              <h2 className="mb-3 text-xl font-semibold">{t('appt.invoice')}</h2>
              <ul className="divide-y rounded-lg border bg-card text-sm">
                {a.invoice.lines.map((line) => <li key={line.description} className="flex justify-between px-4 py-2.5"><span>{line.description}</span><span className="num">{formatInr(line.amountInr)}</span></li>)}
                <li className="flex justify-between px-4 py-2.5 font-semibold"><span>{t('appt.total')}</span><span className="num">{formatInr(a.invoice.totalInr)}</span></li>
              </ul>
            </div>
          )}
          {canCancel && <Button variant="outline" onClick={() => cancel.mutate()} disabled={cancel.isPending}>{t('appt.cancel')}</Button>}
        </section>
      </div>
    </div>
  );
}
