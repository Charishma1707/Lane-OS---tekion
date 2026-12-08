'use client';

import { ChevronLeft, ChevronRight, Clock, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CalendarDay } from '@/services/dealer';
import { monthGrid, shiftMonth } from '@/utils/calendar';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const label = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
const toolbarButton = 'flex h-9 items-center justify-center rounded-md border border-white/25 px-3 text-sm hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white';

/** What a day holds, in words, for the cell's accessible name. */
function describeDay(day: CalendarDay | undefined): string[] {
  if (!day) return ['no jobs'];
  return [
    `${day.jobs} ${day.jobs === 1 ? 'job' : 'jobs'}`,
    day.online ? `${day.online} online` : '',
    day.walkIns ? `${day.walkIns} ${day.walkIns === 1 ? 'walk-in' : 'walk-ins'}` : '',
    day.waiting ? `${day.waiting} waiting to be confirmed` : '',
    day.delayed ? `${day.delayed} delayed` : '',
  ].filter(Boolean);
}

function CountRow({ dot, name, count }: { dot: string; name: string; count: number }) {
  if (!count) return null;
  return (
    <span className="flex items-center gap-1.5 text-xs leading-5">
      <span className={cn('size-2 shrink-0 rounded-full', dot)} aria-hidden />
      <span className="truncate">{name}</span>
      <span className="num ml-auto font-medium">{count}</span>
    </span>
  );
}

/** A month at a glance: each day's jobs and where they came from. Picking a day shows its bays. */
export function MonthCalendar({ month, selected, today, days, onSelect, onToday, onMonthChange }: {
  month: string; selected: string; today: string; days: Record<string, CalendarDay> | undefined;
  onSelect: (date: string) => void; onToday: () => void; onMonthChange: (month: string) => void;
}) {
  return (
    <section className="overflow-hidden rounded-lg border bg-card" aria-label="Calendar">
      <div className="flex flex-wrap items-center justify-center gap-2 bg-navy px-3 py-2.5 text-white">
        <button type="button" className={toolbarButton} aria-label="Previous month" onClick={() => onMonthChange(shiftMonth(month, -1))}><ChevronLeft className="size-4" /></button>
        <h2 className="flex h-9 min-w-44 items-center justify-center rounded-md border border-white/25 px-3 text-sm font-semibold" aria-live="polite">{label(`${month}-01`, { month: 'long', year: 'numeric' })}</h2>
        <button type="button" className={cn(toolbarButton, 'gap-2')} onClick={onToday}><span className="size-2 rounded-full bg-emerald-400" aria-hidden />Today</button>
        <button type="button" className={toolbarButton} aria-label="Next month" onClick={() => onMonthChange(shiftMonth(month, 1))}><ChevronRight className="size-4" /></button>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[40rem]">
          <div className="grid grid-cols-7 border-b text-center text-xs font-medium text-muted-foreground" aria-hidden>
            {WEEKDAYS.map((day) => <span key={day} className="py-2">{day}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-px bg-border">
            {monthGrid(month).map((date) => {
              const number = Number(date.slice(8));
              if (!date.startsWith(month)) {
                return <div key={date} className="min-h-24 bg-muted p-2 text-sm text-muted-foreground/60" aria-hidden><span className="num">{number}</span></div>;
              }
              const day = days?.[date];
              const name = label(date, { day: 'numeric', month: 'long' });
              return (
                <button key={date} type="button" onClick={() => onSelect(date)} aria-pressed={date === selected}
                  aria-label={days ? [name, ...describeDay(day)].join(', ') : name}
                  className={cn('flex min-h-24 min-w-0 flex-col gap-1 bg-card p-2 text-left hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
                    date === selected && 'ring-2 ring-inset ring-primary')}>
                  <span className="flex items-center gap-1">
                    <span className={cn('num grid size-6 place-items-center rounded-md text-sm',
                      date === today && 'border border-primary font-semibold', date === selected && 'bg-primary font-semibold text-primary-foreground')}>{number}</span>
                    {day?.waiting ? <span title={`${day.waiting} waiting to be confirmed`}><Clock className="size-3.5 text-amber" aria-hidden /></span> : null}
                    {day?.delayed ? <span title={`${day.delayed} delayed`}><TriangleAlert className="size-3.5 text-destructive" aria-hidden /></span> : null}
                    {day ? <span className="num ml-auto text-xl font-bold leading-none">{day.jobs}</span> : null}
                  </span>
                  {day ? (
                    <span className="block">
                      <CountRow dot="bg-ok" name="Online" count={day.online} />
                      <CountRow dot="bg-signal" name="Walk-ins" count={day.walkIns} />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-3 py-2 text-xs text-muted-foreground">
        <span>The large number is the day&rsquo;s bookings.</span>
        <span className="flex items-center gap-1"><Clock className="size-3.5 text-amber" aria-hidden />Waiting to be confirmed</span>
        <span className="flex items-center gap-1"><TriangleAlert className="size-3.5 text-destructive" aria-hidden />Delayed</span>
      </p>
    </section>
  );
}
