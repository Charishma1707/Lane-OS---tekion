'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatDay, todayIst } from '@/utils/format';

/** A DATE column comes back as midnight UTC; this is its day as YYYY-MM-DD. */
const keyOf = (iso: string) => iso.slice(0, 10);

/** Where a technician's leave or a bay's maintenance stands today. */
export function awayState(from?: string | null, until?: string | null): 'NOW' | 'LATER' | null {
  if (!from || !until) return null;
  const today = todayIst();
  if (keyOf(until) < today) return null;
  return keyOf(from) <= today ? 'NOW' : 'LATER';
}

export function awayLabel(from: string, until: string): string {
  return keyOf(from) === keyOf(until) ? formatDay(`${keyOf(from)}T12:00:00+05:30`) : `${formatDay(`${keyOf(from)}T12:00:00+05:30`)} to ${formatDay(`${keyOf(until)}T12:00:00+05:30`)}`;
}

/**
 * Leave for a technician, maintenance for a bay: the first and last day. Saving moves every visit booked on those days
 * to the next free time; the customer is asked when their time changes.
 */
export function DaysAway({ id, what, action, busy, onSave }: {
  id: string; what: string; action: string; busy: boolean; onSave: (from: string, until: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(todayIst());
  const [until, setUntil] = useState(todayIst());
  if (!open) return <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{action}</Button>;
  return (
    <form className="mt-3 space-y-2 rounded-md border bg-muted/40 p-3" aria-label={`${action} for ${what}`}
      onSubmit={(e) => { e.preventDefault(); onSave(from, until); setOpen(false); }}>
      <div className="flex flex-wrap gap-2">
        <div className="space-y-1">
          <Label htmlFor={`${id}-from`} className="text-xs">First day</Label>
          <Input id={`${id}-from`} type="date" className="h-8 w-40" min={todayIst()} value={from} required
            onChange={(e) => { setFrom(e.target.value); if (until < e.target.value) setUntil(e.target.value); }} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${id}-until`} className="text-xs">Last day</Label>
          <Input id={`${id}-until`} type="date" className="h-8 w-40" min={from} value={until} required onChange={(e) => setUntil(e.target.value)} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Visits booked on these days get the next free time. Customers are asked to accept a new time or pick another day.</p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy}>Save and move visits</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Keep as is</Button>
      </div>
    </form>
  );
}

/** What the move did, in one line for the toast. */
export function movedSummary(replanned: { result: string }[] | undefined): string {
  if (!replanned?.length) return 'No booked visits on those days.';
  const asked = replanned.filter((r) => r.result === 'ASKED').length;
  const moved = replanned.filter((r) => r.result === 'MOVED').length;
  const stuck = replanned.filter((r) => r.result === 'NO_TIME').length;
  return [
    asked && `${asked} customer${asked === 1 ? '' : 's'} asked to accept a new time`,
    moved && `${moved} visit${moved === 1 ? '' : 's'} given to someone else at the same time`,
    stuck && `${stuck} with no free time (see notifications)`,
  ].filter(Boolean).join(', ') + '.';
}
