'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { KpiStrip } from '@/components/dealer/KpiStrip';
import { LaneBoard } from '@/components/dealer/LaneBoard';
import { MonthCalendar } from '@/components/dealer/MonthCalendar';
import { PageHeader } from '@/components/shared/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { dealerService } from '@/services/dealer';
import { formatDay, humanize, timeAgo, todayIst } from '@/utils/format';

export default function DealerDashboard() {
  const summary = useLiveQuery(['summary'], dealerService.summary);
  const today = todayIst();
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const bays = useLiveQuery(['bays', date], () => dealerService.baysOn(date));
  const calendar = useLiveQuery(['bays', 'calendar', month], () => dealerService.bayCalendar(month));
  const days = calendar.data && Object.fromEntries(calendar.data.map((d) => [d.date, d]));
  const board = useRef<HTMLDivElement>(null);
  const openDay = (picked: string) => {
    setDate(picked);
    board.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); // the bays sit below a tall calendar
  };
  const approvals = useLiveQuery(['approvals', 'PENDING'], () => dealerService.approvals('PENDING'));

  return (
    <div className="space-y-6">
      <PageHeader title={date === today ? "Today's lane" : formatDay(`${date}T12:00:00+05:30`)}
        description="Every bay, every job, planned together. Jobs glide to a new slot when the plan changes." />

      {summary.data ? <KpiStrip summary={summary.data} /> : <Skeleton className="h-24 w-full" />}
      <MonthCalendar month={month} selected={date} today={today} days={days} onSelect={openDay} onToday={() => { setMonth(today.slice(0, 7)); setDate(today); }} onMonthChange={setMonth} />
      <div ref={board} className="scroll-mt-4">
        {bays.data ? <LaneBoard bays={bays.data} showClock={date === today} /> : <Skeleton className="h-96 w-full" />}
      </div>


      <section aria-labelledby="queue">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="queue" className="text-xl font-semibold">Needs your approval</h2>
          <Link href="/admin/approvals" className="text-sm text-primary underline underline-offset-4">Open the queue</Link>
        </div>
        <ul className="divide-y rounded-lg border bg-card">
          {(approvals.data ?? []).slice(0, 5).map((a) => (
            <li key={a.id} className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{a.title}</p>
                <p className="text-xs text-muted-foreground">{humanize(a.kind)}, {timeAgo(a.createdAt)}</p>
              </div>
            </li>
          ))}
          {approvals.data?.length === 0 && <li className="px-4 py-6 text-sm text-muted-foreground">Nothing is waiting on you.</li>}
        </ul>
      </section>
    </div>
  );
}
