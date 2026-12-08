'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { CalendarCheck, Clock3 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { BOOKING_STEPS } from './workSteps';
import { WorkingSteps } from '@/components/motion/WorkingSteps';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { customerService, type BookingResult } from '@/services/customer';
import type { PickedService } from '@/services/visitServices';
import { ServicePicker } from './ServicePicker';
import { useT } from '@/lib/i18n/I18nProvider';
import { formatDayTime } from '@/utils/format';

/** Booking: the customer picks a day (and optionally a time); OR-Tools chooses technician, bay and the exact slot. */
export function BookingPanel({ diagnosisId, lowConfidence = false, onBooked, technician }: {
  diagnosisId: string; lowConfidence?: boolean; onBooked?: () => void; technician?: { id: string; name: string } | null;
}) {
  const t = useT();
  const [anyone, setAnyone] = useState(false);
  const chosen = anyone ? null : technician;
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [note, setNote] = useState('');
  const [extras, setExtras] = useState<PickedService[]>([]);
  const [result, setResult] = useState<BookingResult | null>(null);

  const book = useMutation({
    mutationFn: () => customerService.book({
      diagnosisId, preferredDate: date || undefined, preferredTime: time || undefined, customerNote: note.trim() || undefined, technicianId: chosen?.id,
      ...(extras.length ? { extraServices: extras } : {}),
    }),
    onSuccess: (booked) => { setResult(booked); onBooked?.(); },
    onError: (error: Error) => toast.error(error.message),
  });

  const appointment = useQuery({
    queryKey: ['appointment', result?.appointmentId],
    queryFn: () => customerService.appointment(result!.appointmentId),
    enabled: !!result,
  });

  if (result) {
    const a = appointment.data;
    return (
      <section className="rise rounded-2xl border bg-card p-5 sm:p-7" aria-live="polite">
        <h2 className="flex items-center gap-2 text-2xl font-semibold"><span className="pop grid size-10 place-items-center rounded-full bg-ok/15"><CalendarCheck className="size-6 text-ok" aria-hidden /></span>
          {result.requiresApproval ? t('book.received') : t('book.confirmed')}
        </h2>
        {a && (
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
            <div><dt className="text-muted-foreground">{t('book.dropoff')}</dt><dd className="num text-base font-semibold">{formatDayTime(a.slotStart)}</dd></div>
            <div><dt className="text-muted-foreground">{t('book.ready')}</dt><dd className="num text-base font-semibold">{result.requiresApproval ? t('review.notConfirmed') : formatDayTime(a.eta ?? a.slotEnd)}</dd></div>
            <div><dt className="text-muted-foreground">{t('book.techBay')}</dt><dd className="text-base font-semibold">{a.technician?.name}, {a.bay?.code}</dd></div>
          </dl>
        )}
        {result.requiresApproval && (
          <p className="mt-4 rounded-md border border-amber/60 bg-amber/10 px-3 py-2 text-sm">
            {t('review.state.AWAITING_REVIEW')}. {t('review.state.AWAITING_REVIEW.text', { when: a ? formatDayTime(a.slotStart) : '' })}
          </p>
        )}
        <p className="mt-4 text-sm text-muted-foreground">
          {t('book.planned')}{result.decision.etaDeltaMin !== null && result.decision.etaDeltaMin !== 0 && ` ${t('book.vsPlan', { n: `${result.decision.etaDeltaMin > 0 ? '+' : ''}${result.decision.etaDeltaMin}` })}`}
        </p>
        <Button asChild className="mt-5"><Link href={`/portal/appointments/${result.appointmentId}`}>{t('book.track')}</Link></Button>
      </section>
    );
  }

  return (
    <section className="rounded-xl border bg-card p-5 sm:p-7" aria-labelledby="book-title">
      <h2 id="book-title" className="flex items-center gap-2 text-2xl font-semibold"><Clock3 className="size-6" aria-hidden />{t('book.title')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('book.hint')}</p>
      {chosen && (
        <p className="mt-3 flex flex-wrap items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm">
          <span className="font-medium">{t('techs.bookingWith', { name: chosen.name })}</span>
          <Button type="button" size="sm" variant="ghost" onClick={() => setAnyone(true)}>{t('techs.anyone')}</Button>
        </p>
      )}
      <div className="mt-4">
        <h3 className="mb-2 text-base font-semibold">{t('pick.addTitle')}</h3>
        <ServicePicker diagnosisId={diagnosisId} value={extras} onChange={setExtras} compact />
      </div>
      <form className="mt-4 flex flex-wrap items-end gap-4" onSubmit={(e) => { e.preventDefault(); book.mutate(); }}>
        <div className="space-y-1.5"><Label htmlFor="date">{t('book.day')}</Label><Input id="date" type="date" min={new Date().toISOString().slice(0, 10)} value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="time">{t('book.notBefore')}</Label><Input id="time" type="time" min="09:00" max="17:00" value={time} onChange={(e) => setTime(e.target.value)} /></div>
        <div className="w-full space-y-1.5">
          <Label htmlFor="note">{t('book.noteLabel')}</Label>
          <Textarea id="note" rows={3} maxLength={1000} placeholder={t('book.notePlaceholder')} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <Button type="submit" disabled={book.isPending}>{book.isPending ? t('book.finding') : t('book.submit')}</Button>
      </form>
      {book.isPending && <div className="mt-4"><WorkingSteps steps={BOOKING_STEPS.map((key) => t(key))} label={t('work.label')} /></div>}
      {lowConfidence && <p className="mt-3 text-sm text-muted-foreground">{t('book.estimateHint')}</p>}
    </section>
  );
}
