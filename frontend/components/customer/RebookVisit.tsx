'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useT } from '@/lib/i18n/I18nProvider';
import { todayIst } from '@/utils/format';

/** A booked visit that has not started can move to another day; the earliest free time on it is booked. */
export function RebookVisit({ busy, onPick }: { busy: boolean; onPick: (date: string) => void }) {
  const t = useT();
  const [date, setDate] = useState('');
  return (
    <section className="space-y-3 rounded-xl border bg-card p-5" aria-labelledby="rebook-title">
      <h2 id="rebook-title" className="text-lg font-semibold">{t('appt.rebook.title')}</h2>
      <p className="text-sm text-muted-foreground">{t('appt.rebook.text')}</p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (date) onPick(date); }}>
        <div className="space-y-1.5">
          <Label htmlFor="rebook-day">{t('appt.rebook.day')}</Label>
          <Input id="rebook-day" type="date" min={todayIst()} value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <Button type="submit" variant="outline" disabled={busy || !date}>{t('appt.rebook.submit')}</Button>
      </form>
    </section>
  );
}
