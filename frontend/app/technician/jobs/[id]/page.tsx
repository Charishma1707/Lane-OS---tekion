'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FileText, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { use, useState } from 'react';
import { toast } from 'sonner';
import { reasonLine } from '@/components/customer/VisitChange';
import { PageHeader } from '@/components/shared/PageHeader';
import { ExtraParts } from '@/components/shared/ExtraParts';
import { VisitServices } from '@/components/shared/VisitServices';
import { RepairTrack } from '@/components/shared/RepairTrack';
import { ReviewCard } from '@/components/shared/ReviewCard';
import { JobActions } from '@/components/technician/JobActions';
import { JobBrief } from '@/components/technician/JobBrief';
import { OutcomeForm } from '@/components/technician/OutcomeForm';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { ApiError, fileUrl } from '@/lib/api';
import { useT } from '@/lib/i18n/I18nProvider';
import { reviewService } from '@/services/review';
import { technicianService } from '@/services/technician';
import type { RepairStage } from '@/types';
import { formatDay, formatDayTime, formatTime, percent, plainExplanation, plainText } from '@/utils/format';

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-lg border bg-card p-4"><h2 className="mb-3 text-base font-semibold">{title}</h2>{children}</section>;
}

export default function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const client = useQueryClient();
  const { data: job, isLoading, error } = useLiveQuery(['tech-job', id], () => technicianService.job(id));
  const [stageNote, setStageNote] = useState('');
  const [note, setNote] = useState('');
  const [share, setShare] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: ['tech-job', id] });
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : String(e));
  const setStage = useMutation({ mutationFn: (stage: RepairStage) => technicianService.setStage(id, stage, stageNote), onSuccess: (_r, stage) => { setStageNote(''); toast.success(t('tech.job.stageUpdated')); client.setQueryData(['tech-job', id], (old: typeof job) => (old ? { ...old, stage } : old)); refresh(); }, onError: fail });
  const addNote = useMutation({ mutationFn: () => technicianService.addNote(id, note, share), onSuccess: () => { setNote(''); setShare(false); toast.success(t('tech.job.noteSaved')); refresh(); }, onError: fail });

  if (error) return <p role="alert" className="text-sm text-destructive">{error instanceof ApiError ? error.message : String(error)}</p>;
  if (isLoading || !job) return <Skeleton className="h-96 w-full" />;
  const v = job.vehicle;

  return (
    <>
      <Link href="/technician/jobs" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" aria-hidden />{t('tech.job.back')}</Link>
      <PageHeader title={job.serviceType} description={`${v.make} ${v.model} · ${v.registrationNo} · ${formatDayTime(job.slotStart)} – ${formatTime(job.slotEnd)}`} />
      <RepairTrack stage={job.stage} className="mb-6" />

      {job.workState === 'AWAITING_REVIEW' && job.status !== 'CANCELLED' && (
        <div className="mb-4"><ReviewCard jobId={id} load={reviewService.technician.load} submit={reviewService.technician.submit} onDone={refresh} /></div>
      )}
      {(job.workState === 'AWAITING_CUSTOMER' || job.workState === 'WAITING_FOR_PARTS') && (
        <div role="status" className="mb-4 rounded-md border border-amber/60 bg-amber/10 px-3 py-2 text-sm">
          <p className="font-medium">{t(`review.state.${job.workState}`)}</p>
          {job.workState === 'AWAITING_CUSTOMER' && job.change?.reason && (
            <p className="mt-1">{formatDayTime(job.change.fromStart)} → {formatDayTime(job.change.toStart)}. {reasonLine(t, job.change.reason)}</p>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {job.status !== 'CANCELLED' && <VisitServices appointmentId={id} role="TECHNICIAN" open={job.status !== 'COMPLETED'} onChanged={refresh} />}
          {job.status !== 'CANCELLED' && <ExtraParts appointmentId={id} role="TECHNICIAN" onChanged={refresh} />}
          {job.brief && <JobBrief brief={job.brief} />}
          <Block title={t('tech.job.updateStatus')}>
            <div className="flex flex-wrap gap-2">
              {job.allowedNextStages.map((s) => <Button key={s} onClick={() => setStage.mutate(s)} disabled={setStage.isPending}>{t('tech.job.confirmStage', { stage: t(`track.${s}`) })}</Button>)}
            </div>
            <Textarea className="mt-3" placeholder={t('tech.job.noteOptional')} aria-label={t('tech.job.noteOptional')} value={stageNote} onChange={(e) => setStageNote(e.target.value)} />
            <div className="mt-4"><JobActions id={id} partOptions={job.partOptions} /></div>
          </Block>

          {job.customerNote && <Block title={t('tech.job.customerNote')}><p className="whitespace-pre-line text-sm">{job.customerNote}</p></Block>}

          <Block title={t('tech.job.complaint')}>
            {job.complaint ? (<>
              <p className="text-sm">{job.complaint.text}</p>
              {job.complaint.transcript && <p className="mt-2 text-sm text-muted-foreground">{t('tech.job.said')}: {job.complaint.transcript}</p>}
              <h3 className="mb-2 mt-4 text-sm font-medium">{t('tech.job.images')}</h3>
              {job.complaint.images.length === 0 ? <p className="text-sm text-muted-foreground">{t('tech.job.noImages')}</p>
                : <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{job.complaint.images.map((i) => (
                  // eslint-disable-next-line @next/next/no-img-element -- customer photos come from signed storage links
                  <figure key={i.id}>{i.unavailable ? <p className="grid aspect-video place-items-center rounded-md border border-dashed p-2 text-center text-xs text-muted-foreground">{t('chat.photoUnavailable')}</p> : <img src={fileUrl(i.url)} alt={i.visionSummary ?? ''} className="aspect-video w-full rounded-md border object-cover" />}{i.visionSummary && <figcaption className="mt-1 text-xs text-muted-foreground">{i.visionSummary}</figcaption>}</figure>))}</div>}
            </>) : <p className="text-sm text-muted-foreground">—</p>}
          </Block>

          {job.diagnosis && (
            <Block title={t('tech.job.diagnosis')}>
              <div className="flex flex-wrap items-center gap-2"><p className="font-medium">{job.diagnosis.fault}</p>
                <Badge variant="secondary">{t(`tech.SEVERITY.${job.diagnosis.severity}`)}</Badge>{job.diagnosis.confidence != null && <Badge variant="outline">{t('tech.confidence')} {percent(job.diagnosis.confidence)}</Badge>}</div>
              <p className="mt-2 text-sm text-muted-foreground">{t('tech.job.explanation')}: {plainExplanation(job.diagnosis.explanation)}</p>
              <p className="mt-1 text-sm">{t('tech.job.estimated')}: {t('tech.job.minutes', { n: job.diagnosis.estimatedMinutes })}</p>
              <h3 className="mb-1 mt-4 text-sm font-medium">{t('tech.job.parts')}</h3>
              {job.diagnosis.parts.length === 0 ? <p className="text-sm text-muted-foreground">{t('tech.job.noParts')}</p> : (
                <ul className="divide-y text-sm">{job.diagnosis.parts.map((p) => (
                  <li key={p.id} className="flex items-center justify-between py-1.5"><span>{p.quantity} × {p.name} <span className="num text-muted-foreground">{p.sku}</span></span>
                    {p.safetyCritical && <span className="flex items-center gap-1 text-xs text-destructive"><ShieldAlert className="size-3.5" aria-hidden />{t('tech.job.safety')}</span>}</li>))}</ul>)}
            </Block>)}

          {job.diagnosis && <Block title={t('tech.outcome.title')}><OutcomeForm id={id} predicted={job.diagnosis.fault} options={job.faultOptions} outcome={job.outcome} /></Block>}

          <Block title={t('tech.job.procedure')}>
            {job.procedure.length === 0 ? <p className="text-sm text-muted-foreground">{t('tech.job.noProcedure')}</p>
              : <div className="space-y-3">{job.procedure.map((p, i) => <div key={i}><p className="text-sm font-medium">{p.title} · {p.heading}</p><p className="whitespace-pre-line text-sm text-muted-foreground">{plainText(p.snippet)}</p></div>)}</div>}
          </Block>

          <Block title={t('tech.job.notes')}>
            <Textarea placeholder={t('tech.job.addNote')} aria-label={t('tech.job.addNote')} value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-sm"><Switch checked={share} onCheckedChange={setShare} />{t('tech.job.shareNote')}</label>
              <Button onClick={() => addNote.mutate()} disabled={addNote.isPending || note.trim().length < 2}>{t('tech.job.addNote')}</Button>
            </div>
            <ul className="mt-4 space-y-2">{job.repair?.notes.length ? job.repair.notes.map((n) => (
              <li key={n.id} className="rounded-md bg-muted/50 p-2 text-sm">{n.text}<span className="mt-1 block text-xs text-muted-foreground">{formatDayTime(n.createdAt)}{n.visibleToCustomer ? ` · ${t('tech.job.shareNote')}` : ''}</span></li>))
              : <li className="text-sm text-muted-foreground">{t('tech.job.noNotes')}</li>}</ul>
          </Block>
        </div>

        <div className="space-y-4">
          <Block title={t('tech.job.customer')}><p className="text-sm font-medium">{job.customer.name}</p>{job.customer.phone && <p className="num text-sm text-muted-foreground">{job.customer.phone}</p>}</Block>
          <Block title={t('tech.job.vehicle')}>
            <p className="text-sm font-medium">{v.year} {v.make} {v.model}{v.variant ? ` ${v.variant}` : ''}</p>
            <p className="num text-sm text-muted-foreground">{v.registrationNo} · {v.odometerKm.toLocaleString()} km</p>
            <p className="text-sm text-muted-foreground">{[v.fuelType, v.transmission].filter(Boolean).join(' · ')}</p>
            {v.warrantyExpires && <p className="mt-1 text-xs text-muted-foreground">{formatDay(v.warrantyExpires)}</p>}
          </Block>
          {job.partRequests.length > 0 && (
            <Block title={t('tech.act.parts')}><ul className="space-y-1 text-sm">{job.partRequests.map((p) => <li key={p.id}>
                <div className="flex justify-between gap-2"><span>{p.quantity} × {p.partName}</span><Badge variant="outline">{t(`tech.parts.status.${p.status}`)}</Badge></div>
                {p.reservation && p.status !== 'REJECTED' && (
                  <p className="text-xs text-muted-foreground">{p.reservation.warehouse?.name ?? t('tech.parts.ownStore')}
                    {p.reservation.distanceKm != null && ` · ${p.reservation.distanceKm} km`}{p.reservation.estimated && ` (${t('tech.parts.estimate')})`}
                    {p.status === 'ORDERED' && ` · ${t('tech.parts.expected', { time: new Date(p.reservation.expectedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) })}`}</p>
                )}
              </li>)}</ul></Block>)}
          <Block title={t('tech.job.history')}>
            {job.history.visits.length + job.history.repairs.length === 0 ? <p className="text-sm text-muted-foreground">{t('tech.job.noHistory')}</p>
              : <ul className="space-y-1.5 text-sm">{job.history.repairs.map((r) => <li key={r.id}><span className="font-medium">{r.fault}</span><span className="block text-xs text-muted-foreground">{formatDay(r.performedAt)} · {r.summary}</span></li>)}
                {job.history.visits.map((a) => <li key={a.id}>{a.serviceType}<span className="block text-xs text-muted-foreground">{formatDay(a.slotStart)}</span></li>)}</ul>}
          </Block>
          <Block title={t('tech.job.documents')}>
            {job.documents.length === 0 ? <p className="text-sm text-muted-foreground">{t('tech.job.noDocuments')}</p>
              : <ul className="space-y-1.5 text-sm">{job.documents.map((d) => <li key={d.id}><a href={fileUrl(d.url)} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-primary hover:underline"><FileText className="size-4" aria-hidden />{d.title}</a></li>)}</ul>}
          </Block>
          <Block title={t('tech.job.timeline')}>
            <ol className="space-y-2 text-sm">{job.repair?.events.slice().reverse().map((e) => <li key={e.id}><span className="font-medium">{t(`track.${e.stage}`)}</span><span className="block text-xs text-muted-foreground">{formatDayTime(e.createdAt)} · {e.note}</span></li>)}</ol>
          </Block>
        </div>
      </div>
    </>
  );
}
