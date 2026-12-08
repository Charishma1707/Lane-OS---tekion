'use client';

import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { warehouseService } from '@/services/warehouses';
import { formatDayTime } from '@/utils/format';

const OUTCOME: Record<string, string> = {
  ASKED: 'The customer was sent the next free time after it to accept, and the technician was told.',
  MOVED: 'The visit was given to another technician at the same time.',
  NO_TIME: 'No free time was found in the next seven days. Please call the customer.',
  NOT_NEEDED: 'The visit still has time, so it stays. The technician and customer were told.',
  UNCHANGED: 'The visit was not changed.',
};

/** The part did not come: the desk says how many days late, and the visit is moved to after the new arrival. */
export function PartDelay({ requestId, partName, onDone }: { requestId: string; partName: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState('2');
  const delay = useMutation({
    mutationFn: () => warehouseService.delay(requestId, Number(days)),
    onSuccess: (result) => {
      setOpen(false);
      toast.success(`${partName} now arrives ${formatDayTime(result.expectedAt)}. ${OUTCOME[result.rescheduled]}`, { duration: 8000 });
      onDone();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  if (!open) return <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Not arrived / delayed</Button>;
  return (
    <form className="inline-flex flex-wrap items-end gap-2 text-left" aria-label={`Report ${partName} delayed`} onSubmit={(e) => { e.preventDefault(); delay.mutate(); }}>
      <div className="space-y-1">
        <Label htmlFor={`delay-${requestId}`} className="text-xs">Days late</Label>
        <Input id={`delay-${requestId}`} type="number" min={1} max={30} required className="num h-8 w-20" value={days} onChange={(e) => setDays(e.target.value)} />
      </div>
      <Button type="submit" size="sm" disabled={delay.isPending || !days}>{delay.isPending ? 'Rescheduling…' : 'Reschedule'}</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Back</Button>
    </form>
  );
}
