'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { use, useRef } from 'react';
import { toast } from 'sonner';
import { VisitChange } from '@/components/customer/VisitChange';
import { MissingParts } from '@/components/dealer/MissingParts';
import { ExtraParts } from '@/components/shared/ExtraParts';
import { VisitServices } from '@/components/shared/VisitServices';
import { ReviewCard } from '@/components/shared/ReviewCard';
import { WhyThisPlan } from '@/components/shared/WhyThisPlan';
import { EmptyState } from '@/components/shared/PageHeader';
import { RepairTrack } from '@/components/shared/RepairTrack';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { fileUrl } from '@/lib/api';
import { customerService } from '@/services/customer';
import { dealerService } from '@/services/dealer';
import { followUpService } from '@/services/followUps';
import { reviewService } from '@/services/review';
import { formatDayTime, formatInr, humanize } from '@/utils/format';
import { FileDropZone } from '@/components/shared/FileDropZone';

export default function DealerAppointmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const client = useQueryClient();
  const photoInput = useRef<HTMLInputElement>(null);
  const query = useLiveQuery(['appointment', id], () => customerService.appointment(id));
  const refresh = () => ['appointment', 'bays', 'summary'].forEach((key) => client.invalidateQueries({ queryKey: [key] }));

  const advance = useMutation({
    mutationFn: () => dealerService.advanceRepair(id),
    onSuccess: () => { refresh(); toast.success('Stage updated. The customer was notified.'); },
    onError: (error: Error) => toast.error(error.message),
  });
  const addPhoto = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      form.append('caption', 'Technician photo');
      return dealerService.addRepairPhoto(id, form);
    },
    onSuccess: () => { refresh(); toast.success('Photo shared with the customer'); },
    onError: (error: Error) => toast.error(error.message),
  });

  const answer = useMutation({
    mutationFn: (date?: string) => reviewService.decide(id, date),
    onSuccess: () => { refresh(); toast.success('Recorded for the customer'); },
    onError: (error: Error) => toast.error(error.message),
  });

  const ask = useMutation({
    mutationFn: () => followUpService.ask(id),
    onSuccess: () => { refresh(); toast.success('Sent to the customer'); },
    onError: (error: Error) => toast.error(error.message),
  });

  if (query.isLoading) return <Skeleton className="h-96 w-full" />;
  const a = query.data;
  if (!a) return <EmptyState title="Appointment not found" />;
  const done = a.status === 'COMPLETED' || a.repair?.stage === 'VEHICLE_READY';
  // The server refuses stage changes until the job is checked and any change accepted.
  const unchecked = a.workState === 'AWAITING_REVIEW' || a.workState === 'AWAITING_CUSTOMER';

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{a.customer.user.name}, {a.vehicle.make} {a.vehicle.model}, {a.vehicle.registrationNo}</p>
          <h1 className="mt-1 text-3xl font-semibold">{a.serviceType}</h1>
        </div>
        <StatusBadge status={a.status} workState={a.workState} className="text-sm" />
      </header>

      {a.workState === 'AWAITING_REVIEW' && a.status !== 'CANCELLED' && (
        <ReviewCard jobId={id} load={reviewService.desk.load} submit={reviewService.desk.submit} onDone={refresh} />
      )}
      {a.workState === 'AWAITING_CUSTOMER' && a.status !== 'CANCELLED' && a.reviewDetail?.change && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">The customer has not answered. If they tell you in person or on the phone, record it here.</p>
          <VisitChange change={a.reviewDetail.change} note={a.reviewDetail.note} busy={answer.isPending}
            onAccept={() => answer.mutate(undefined)} onOtherDay={(date) => answer.mutate(date)} />
        </div>
      )}
      {(a.workState === 'WAITING_FOR_PARTS' || a.repair?.stage === 'WAITING_FOR_PARTS') && a.status !== 'CANCELLED' && (
        <MissingParts appointmentId={id} onChanged={refresh} />
      )}

      {a.status !== 'CANCELLED' && <VisitServices appointmentId={id} role="ADMIN" open={a.status !== 'COMPLETED'} onChanged={refresh} />}
      {a.status !== 'CANCELLED' && <ExtraParts appointmentId={id} role="ADMIN" onChanged={refresh} />}

      <FileDropZone accept="image/*" disabled={addPhoto.isPending || !a.repair} onFiles={([file]) => addPhoto.mutate(file)} className="rounded-lg">
      <section className="rounded-lg border bg-card p-5">
        <RepairTrack stage={a.repair?.stage ?? null} />
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
          <Button onClick={() => advance.mutate()} disabled={advance.isPending || done || unchecked || !a.repair}><ChevronRight className="size-4" aria-hidden />Move to next stage</Button>
          <Button variant="outline" onClick={() => photoInput.current?.click()} disabled={addPhoto.isPending || !a.repair}><Camera className="size-4" aria-hidden />Share a photo</Button>
          <input ref={photoInput} type="file" accept="image/*" className="sr-only" aria-label="Choose a photo to share"
            onChange={(e) => { const file = e.target.files?.[0]; if (file) addPhoto.mutate(file); e.target.value = ''; }} />
          {a.status === 'COMPLETED' && !a.followUp && (
            <Button variant="outline" onClick={() => ask.mutate()} disabled={ask.isPending}>Ask how the car is</Button>
          )}
          {a.followUp && <Link href="/admin/follow-ups" className="text-sm text-primary underline underline-offset-4">Check-in sent. See Follow-ups</Link>}
        </div>
      </section>
      </FileDropZone>

      <dl className="grid gap-4 rounded-lg border bg-card p-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div><dt className="text-muted-foreground">Slot</dt><dd className="num font-medium">{formatDayTime(a.slotStart)}</dd></div>
        <div><dt className="text-muted-foreground">Estimated ready</dt><dd className="num font-medium">{formatDayTime(a.eta ?? a.slotEnd)}</dd></div>
        <div><dt className="text-muted-foreground">Technician</dt><dd className="font-medium">{a.technician?.name ?? 'Unassigned'}</dd></div>
        <div><dt className="text-muted-foreground">Bay</dt><dd className="font-medium">{a.bay?.code ?? 'None'}</dd></div>
        {a.diagnosis && <div><dt className="text-muted-foreground">Diagnosis</dt><dd className="font-medium">{a.diagnosis.fault}</dd></div>}
        {a.diagnosis && <div><dt className="text-muted-foreground">Estimate</dt><dd className="num font-medium">{formatInr(a.diagnosis.estimatedCostInr)}</dd></div>}
        <div><dt className="text-muted-foreground">Source</dt><dd className="font-medium">{humanize(a.source)}</dd></div>
        {a.invoice && <div><dt className="text-muted-foreground">Invoiced</dt><dd className="num font-medium">{formatInr(a.invoice.totalInr)}</dd></div>}
      </dl>

      <WhyThisPlan reasons={a.planReasons} />

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-3 text-xl font-semibold">Timeline</h2>
          <ol className="space-y-3 text-sm">
            {[...(a.repair?.events ?? [])].reverse().map((e) => (
              <li key={e.id} className="rounded-md border bg-card px-3 py-2"><span className="font-medium">{humanize(e.stage)}</span><span className="num ml-2 text-xs text-muted-foreground">{formatDayTime(e.createdAt)}</span><p className="text-muted-foreground">{e.note}</p></li>
            ))}
          </ol>
        </section>
        <section>
          <h2 className="mb-3 text-xl font-semibold">Shared photos</h2>
          <ul className="grid grid-cols-2 gap-3">
            {a.repair?.images.map((img) => (
              // eslint-disable-next-line @next/next/no-img-element
              <li key={img.id}><img src={fileUrl(img.url)} alt={img.caption ?? 'Repair photo'} className="aspect-[4/3] w-full rounded-md border object-cover" /></li>
            ))}
          </ul>
          {!a.repair?.images.length && <p className="text-sm text-muted-foreground">No photos shared yet.</p>}
        </section>
      </div>
    </div>
  );
}
