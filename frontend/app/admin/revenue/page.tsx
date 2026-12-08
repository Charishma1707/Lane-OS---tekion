'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { reasonLine } from '@/components/customer/DueSoonCard';
import { EmptyState, PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import { reminderService, type ReminderRow, type ReminderStatus } from '@/services/reminders';
import { formatDay, formatInr, percent, timeAgo } from '@/utils/format';

const VIEWS: { key: string; label: string; statuses: ReminderStatus[] }[] = [
  { key: 'open', label: 'Waiting for the customer', statuses: ['DUE', 'SENT'] },
  { key: 'booked', label: 'Booked', statuses: ['BOOKED'] },
  { key: 'elsewhere', label: 'Done elsewhere', statuses: ['DONE_ELSEWHERE'] },
  { key: 'dismissed', label: 'Customer said done', statuses: ['DISMISSED'] },
];

const STATUS: Record<ReminderStatus, string> = {
  DUE: 'Not sent yet', SENT: 'Reminded', BOOKED: 'Booked', DISMISSED: 'Customer said done', DONE_ELSEWHERE: 'Done elsewhere',
};

export default function RevenuePage() {
  const { t } = useI18n();
  const client = useQueryClient();
  const [view, setView] = useState('open');
  const query = useQuery({
    queryKey: ['reminders'],
    queryFn: () => reminderService.overview('en'),
    // while a run is going, check every two seconds so the numbers fill in as it works
    refetchInterval: (q) => (q.state.data?.running ? 2000 : 15000),
  });
  const run = useMutation({
    mutationFn: reminderService.run,
    onSuccess: (result) => {
      toast.success(result.started ? 'Checking every car now' : 'A check is already running');
      void client.invalidateQueries({ queryKey: ['reminders'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (query.isLoading) return <Skeleton className="h-96 w-full" />;
  const data = query.data;
  if (!data) return <EmptyState title="Could not load the reminders" />;
  const { totals } = data;
  const shown = data.items.filter((r) => VIEWS.find((v) => v.key === view)!.statuses.includes(r.status));
  const running = data.running || run.isPending;

  return (
    <>
      <PageHeader
        title="Revenue opportunities"
        description="Services your customers' cars are due for, worked out every morning from mileage, age and service records. Each customer gets one short reminder in their language, at most once a month per service."
        actions={
          <Button onClick={() => run.mutate()} disabled={running}>
            <RefreshCw className={cn('size-4', running && 'animate-spin')} aria-hidden />{running ? 'Checking cars' : 'Run now'}
          </Button>
        }
      />

      <p className="mb-6 text-sm text-muted-foreground" aria-live="polite">
        {data.lastRunAt
          ? `Last check ${timeAgo(data.lastRunAt)}${data.lastRun?.cars !== undefined ? `: ${data.lastRun.cars} cars checked, ${data.lastRun.due ?? 0} services due, ${data.lastRun.sent ?? 0} customers reminded.` : '.'}`
          : 'No check has run yet. Press Run now, or it runs by itself each morning.'}
      </p>

      <dl className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Waiting to be booked" value={formatInr(totals.openValueInr)} note={`${totals.open} services`} strong />
        <Tile label="Falls due this month" value={formatInr(totals.dueThisMonthInr)} note="including overdue" />
        <Tile label="Booked from reminders" value={formatInr(totals.bookedValueInr)} note={`${totals.booked} visits${totals.earnedInr ? `, ${formatInr(totals.earnedInr)} invoiced` : ''}`} />
        <Tile label="Booking rate" value={totals.bookingRate === null ? 'None yet' : percent(totals.bookingRate)} note={`${totals.doneElsewhere} done elsewhere, ${totals.dismissed} said done`} />
      </dl>

      <div role="tablist" className="mb-4 flex flex-wrap gap-1 border-b">
        {VIEWS.map((v) => (
          <button key={v.key} role="tab" aria-selected={view === v.key} onClick={() => setView(v.key)}
            className={cn('-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition-colors', view === v.key ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
            {v.label} <span className="num text-xs text-muted-foreground">({data.items.filter((r) => v.statuses.includes(r.status)).length})</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <EmptyState title="Nothing here" hint={view === 'open' ? 'Press Run now to check every car against the service schedule.' : undefined} />
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {shown.map((r) => <Row key={r.id} row={r} reason={reasonLine(t, r.reason)} />)}
        </ul>
      )}
    </>
  );
}

function Tile({ label, value, note, strong }: { label: string; value: string; note: string; strong?: boolean }) {
  return (
    <div className={cn('rounded-xl border bg-card p-4', strong && 'border-primary/50 bg-primary/5')}>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="num mt-1 text-2xl font-semibold">{value}</dd>
      <dd className="mt-0.5 text-xs text-muted-foreground">{note}</dd>
    </div>
  );
}

function Row({ row, reason }: { row: ReminderRow; reason: string }) {
  return (
    <li className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_auto] sm:items-start">
      <div>
        <p className="font-medium">{row.service.name}<span className="font-normal text-muted-foreground">, {row.customerName}</span></p>
        <p className="num text-sm text-muted-foreground">{row.vehicle.label}, {row.vehicle.registrationNo}</p>
        <p className="mt-1 text-sm">{reason}</p>
        {row.evidence && <p className="mt-1 text-sm text-muted-foreground">Their invoice says: “{row.evidence}”</p>}
      </div>
      <div className="text-sm sm:text-right">
        <p className="num font-semibold">{formatInr(row.valueInr)}</p>
        <p className={cn(row.overdue && (row.status === 'DUE' || row.status === 'SENT') ? 'font-medium text-signal' : 'text-muted-foreground')}>
          {row.overdue ? 'Overdue' : `Due ${formatDay(row.dueDate)}`}
        </p>
        <p className="text-muted-foreground">
          {STATUS[row.status]}{row.sentAt && row.status === 'SENT' ? ` ${timeAgo(row.sentAt)}` : ''}
          {row.appointmentId && <> <Link className="text-primary underline underline-offset-4" href={`/admin/appointments/${row.appointmentId}`}>Open visit</Link></>}
        </p>
      </div>
    </li>
  );
}
