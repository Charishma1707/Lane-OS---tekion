'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Wrench } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { reminderService, type DueService, type ReminderReason } from '@/services/reminders';
import { formatDay, formatInr, todayIst } from '@/utils/format';

type T = ReturnType<typeof useI18n>['t'];

export function reasonLine(t: T, reason: ReminderReason): string {
  if (reason.kind === 'TIME') return t('due.reason.TIME', { months: reason.months });
  if (reason.kind === 'WARRANTY') return t('due.reason.WARRANTY', { date: formatDay(reason.date) });
  return t('due.reason.KM', { km: reason.km.toLocaleString('en-IN'), dueKm: reason.dueKm.toLocaleString('en-IN') });
}

/** Services the car is due for, worked out from its mileage, age and record. Book in one step, or say it was done. */
export function DueSoonCard({ vehicleId }: { vehicleId?: string }) {
  const { t, lang } = useI18n();
  const due = useQuery({ queryKey: ['reminders-mine', lang], queryFn: () => reminderService.mine(lang) });
  const items = (due.data ?? []).filter((r) => !vehicleId || r.vehicle.id === vehicleId);
  if (!items.length) return null;

  return (
    <section aria-labelledby="due-title" className="rounded-2xl border-2 border-amber/70 bg-card p-5 shadow-soft">
      <h2 id="due-title" className="flex items-center gap-2 text-xl font-semibold"><Wrench className="size-5" aria-hidden />{t('due.title')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('due.hint')}</p>
      <ul className="mt-4 divide-y">
        {items.map((r) => <DueRow key={r.id} item={r} showCar={!vehicleId} />)}
      </ul>
    </section>
  );
}

function DueRow({ item, showCar }: { item: DueService; showCar: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [picking, setPicking] = useState(false);
  const [date, setDate] = useState('');
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['reminders-mine'] });

  const book = useMutation({
    mutationFn: () => reminderService.book(item.id, { preferredDate: date || undefined }),
    onSuccess: (booked) => {
      toast.success(t('due.booked'));
      void refresh();
      void queryClient.invalidateQueries({ queryKey: ['appointments'] });
      router.push(`/portal/appointments/${booked.appointmentId}`);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const dismiss = useMutation({
    mutationFn: () => reminderService.dismiss(item.id),
    onSuccess: () => { toast.success(t('due.doneThanks')); void refresh(); },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-base font-semibold">{item.service.name}</p>
        <p className="num text-sm font-medium">{t('due.from', { price: formatInr(item.valueInr) })}</p>
      </div>
      {showCar && <p className="num text-xs text-muted-foreground">{item.vehicle.label}, {item.vehicle.registrationNo}</p>}
      <p className="mt-1 flex items-center gap-1.5 text-sm">
        <CalendarClock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className={item.overdue ? 'font-medium text-signal' : ''}>{item.overdue ? t('due.overdue') : t('due.by', { date: formatDay(item.dueDate) })}</span>
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{reasonLine(t, item.reason)}</p>

      {picking ? (
        <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); book.mutate(); }}>
          <div className="space-y-1.5">
            <Label htmlFor={`due-day-${item.id}`}>{t('due.day')}</Label>
            <Input id={`due-day-${item.id}`} type="date" min={todayIst()} value={date} onChange={(e) => setDate(e.target.value)} className="w-44" />
          </div>
          <Button type="submit" disabled={book.isPending}>{book.isPending ? t('due.booking') : t('due.confirm')}</Button>
          <Button type="button" variant="ghost" onClick={() => setPicking(false)} disabled={book.isPending}>{t('due.cancel')}</Button>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setPicking(true)}>{t('due.book')}</Button>
          <Button size="sm" variant="outline" onClick={() => dismiss.mutate()} disabled={dismiss.isPending}>{t('due.done')}</Button>
        </div>
      )}
    </li>
  );
}
