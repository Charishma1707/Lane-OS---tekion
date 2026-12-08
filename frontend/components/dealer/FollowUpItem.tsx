'use client';

import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { followUpService, type FollowUpRow, type FollowUpStatus } from '@/services/followUps';
import { formatDay } from '@/utils/format';

const STATE: Record<FollowUpStatus, string> = {
  ASKED: 'No response yet', FINE: 'Working fine', PROBLEM: 'Problem reported', BOOKED: 'Re-check booked', CLOSED: 'Closed',
};

/** One check-in as the admin sees it: what was said, the hint, and the two things to do about a problem. */
export function FollowUpItem({ row, today, onChanged }: { row: FollowUpRow; today: string; onChanged?: () => void }) {
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const fail = (error: Error) => toast.error(error.message);
  const book = useMutation({
    mutationFn: () => followUpService.book(row.id, { date: date || undefined }),
    onSuccess: () => { toast.success('Re-check booked. The technician now confirms it.'); onChanged?.(); },
    onError: fail,
  });
  const close = useMutation({
    mutationFn: () => followUpService.close(row.id, note.trim()),
    onSuccess: () => { toast.success('Closed'); onChanged?.(); },
    onError: fail,
  });
  const open = row.status === 'PROBLEM';

  return (
    <li className="space-y-3 px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{row.customer}, {row.vehicle}, {row.registrationNo}</p>
          <p className="text-xs text-muted-foreground">
            <Link href={`/admin/appointments/${row.appointmentId}`} className="underline underline-offset-2">{row.service}</Link>
            {' on '}{formatDay(row.date)}{row.technician && ` by ${row.technician}`}
          </p>
        </div>
        <Badge variant={open ? 'default' : 'outline'}>{STATE[row.status]}</Badge>
      </div>

      {row.problem && <p className="text-sm">“{row.problem}”</p>}
      {row.problem && (
        <p className="flex flex-wrap gap-2">
          <Badge variant={row.hint === 'SAME_PART' ? 'default' : 'secondary'}>{row.hint === 'SAME_PART' ? 'Likely the same fault' : 'Advisor to check'}</Badge>
          <Badge variant="outline">{row.comeback ? 'Comeback, in warranty' : 'Out of warranty'}</Badge>
          {row.component && <span className="text-xs text-muted-foreground">Part mentioned: {row.component.toLowerCase()}</span>}
        </p>
      )}
      {row.closedNote && <p className="text-xs text-muted-foreground">Closed: {row.closedNote}</p>}
      {row.rebookedId && <Link href={`/admin/appointments/${row.rebookedId}`} className="text-sm text-primary underline underline-offset-4">Open the re-check</Link>}

      {open && (
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div className="flex items-end gap-2">
            <div className="space-y-1">
              <Label htmlFor={`day-${row.id}`}>Re-check day</Label>
              <Input id={`day-${row.id}`} type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <Button onClick={() => book.mutate()} disabled={book.isPending}>Book a re-check</Button>
          </div>
          <div className="flex items-end gap-2">
            <div className="space-y-1">
              <Label htmlFor={`note-${row.id}`}>Reason for closing</Label>
              <Input id={`note-${row.id}`} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <Button variant="outline" onClick={() => close.mutate()} disabled={note.trim().length < 3 || close.isPending}>Close</Button>
          </div>
        </div>
      )}
    </li>
  );
}
