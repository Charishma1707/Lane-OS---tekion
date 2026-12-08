'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { FollowUpItem } from '@/components/dealer/FollowUpItem';
import { EmptyState, PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { followUpService } from '@/services/followUps';
import { formatDay } from '@/utils/format';

const SHOWN = 20;

export default function FollowUpsPage() {
  const client = useQueryClient();
  const [find, setFind] = useState('');
  const query = useLiveQuery(['follow-ups'], followUpService.overview);
  const refresh = () => client.invalidateQueries({ queryKey: ['follow-ups'] });
  const ask = useMutation({
    mutationFn: followUpService.ask,
    onSuccess: () => { toast.success('Sent to the customer'); refresh(); },
    onError: (error: Error) => toast.error(error.message),
  });

  if (query.isLoading) return <Skeleton className="h-96 w-full" />;
  const due = query.data?.due ?? [];
  const items = query.data?.items ?? [];
  const wanted = find.trim().toLowerCase();
  const matching = wanted ? due.filter((d) => [d.customer, d.vehicle, d.registrationNo, d.service].join(' ').toLowerCase().includes(wanted)) : due;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

  return (
    <>
      <PageHeader title="Follow-ups" description="Ask customers how the car is after a repair. Reported problems come back here for you to decide." />
      <div className="space-y-8">
        <section aria-labelledby="answers">
          <h2 id="answers" className="mb-3 text-xl font-semibold">Sent check-ins</h2>
          {items.length === 0 && <EmptyState title="Nothing sent yet" />}
          {items.length > 0 && (
            <ul className="divide-y rounded-lg border bg-card">
              {items.map((row) => <FollowUpItem key={row.id} row={row} today={today} onChanged={refresh} />)}
            </ul>
          )}
        </section>

        <section aria-labelledby="due">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="due" className="text-xl font-semibold">Ready to ask</h2>
              <p className="text-sm text-muted-foreground">Visits finished in the last 30 days ({due.length}). Nothing is sent until you press Send.</p>
            </div>
            <Input aria-label="Find a visit" placeholder="Find by name, car or number" value={find} onChange={(e) => setFind(e.target.value)} className="max-w-xs" />
          </div>
          {matching.length === 0 && <EmptyState title="No visits to ask about" />}
          <ul className="divide-y rounded-lg border bg-card empty:hidden">
            {matching.slice(0, SHOWN).map((d) => (
              <li key={d.appointmentId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <Link href={`/admin/appointments/${d.appointmentId}`} className="hover:underline">
                  <span className="block text-sm font-medium">{d.customer}, {d.vehicle}, {d.registrationNo}</span>
                  <span className="text-xs text-muted-foreground">{d.service} on {formatDay(d.date)}</span>
                </Link>
                <Button size="sm" variant="outline" disabled={ask.isPending} onClick={() => ask.mutate(d.appointmentId)}>Send</Button>
              </li>
            ))}
          </ul>
          {matching.length > SHOWN && <p className="mt-2 text-xs text-muted-foreground">Showing {SHOWN} of {matching.length}. Use the search box to find others.</p>}
        </section>
      </div>
    </>
  );
}
