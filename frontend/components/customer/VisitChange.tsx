'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useT } from '@/lib/i18n/I18nProvider';
import type { ChangeReason, VisitChangeDetail } from '@/types';
import { formatDay, formatDayTime, formatInr, todayIst } from '@/utils/format';

/** Why we moved the visit, in the customer's language, from the facts the server keeps. */
export function reasonLine(t: ReturnType<typeof useT>, reason: ChangeReason): string {
  return t(`review.reason.${reason.kind}`, {
    part: reason.part ?? '', from: reason.from ?? '', days: reason.days ?? 1,
    when: reason.arrivesAt ? formatDayTime(reason.arrivesAt) : '', day: reason.asked ? formatDay(`${reason.asked}T12:00:00+05:30`) : '',
  });
}

/** What changed about the visit and why, and the answer to it: accept, or name another day. */
export function VisitChange({ change, note, busy, onAccept, onOtherDay }: {
  change: VisitChangeDetail; note?: string; busy: boolean; onAccept: () => void; onOtherDay: (date: string) => void;
}) {
  const t = useT();
  const [date, setDate] = useState('');
  const rows = [
    { name: t('review.change.time'), before: formatDayTime(change.fromStart), now: formatDayTime(change.toStart) },
    // A visit without a price yet has nothing to compare.
    ...(change.fromCostInr || change.toCostInr ? [{ name: t('review.change.estimate'), before: formatInr(change.fromCostInr), now: formatInr(change.toCostInr) }] : []),
  ];

  return (
    <section className="space-y-4 rounded-xl border-2 border-signal bg-card p-5" aria-label={t('review.change.title')}>
      <h2 className="text-xl font-semibold">{t('review.change.title')}</h2>
      {change.reason && (
        <div className="rounded-md bg-amber/15 p-3 text-sm">
          <p className="font-medium">{t('review.change.why')}</p>
          <p>{reasonLine(t, change.reason)}</p>
        </div>
      )}
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr><th className="pb-1 font-normal" /><th className="pb-1 font-normal">{t('review.change.was')}</th><th className="pb-1 font-normal">{t('review.change.now')}</th></tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name} className="border-t">
              <th scope="row" className="py-2 text-left font-normal text-muted-foreground">{row.name}</th>
              <td className="num py-2">{row.before}</td>
              <td className="num py-2 font-semibold">{row.now}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {note && !change.reason && <p className="text-sm">{t('review.change.reason', { reason: note })}</p>}
      <Button onClick={onAccept} disabled={busy}>{t('review.change.accept')}</Button>
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="other-day">{t('review.change.otherDay')}</Label>
          <Input id="other-day" type="date" min={todayIst()} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <Button variant="outline" onClick={() => onOtherDay(date)} disabled={busy || !date}>{t('review.change.book')}</Button>
      </div>
    </section>
  );
}
