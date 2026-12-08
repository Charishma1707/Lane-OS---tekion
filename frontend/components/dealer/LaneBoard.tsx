'use client';

import { motion } from 'framer-motion';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import type { Bay } from '@/types';
import { formatMinuteOfDay, minuteOfDayIST } from '@/utils/format';

const DAY_START = 9 * 60;
const DAY_END = 18 * 60;
const SPAN = DAY_END - DAY_START;
const ROW_HEIGHT = 44;
const LABEL_WIDTH = 92;
const HOURS = Array.from({ length: 10 }, (_, i) => DAY_START + i * 60);
const MOVED_HIGHLIGHT_MS = 9000;
const DEMO_NOW_MIN = Number(process.env.NEXT_PUBLIC_DEMO_NOW_MINUTE ?? 660);

interface Block {
  id: string; row: number; startMin: number; endMin: number; label: string; sub: string; technician: string; status: string;
}

const TONE: Record<string, string> = {
  IN_PROGRESS: 'bg-primary text-primary-foreground border-primary',
  CONFIRMED: 'bg-card text-foreground border-primary/60',
  DELAYED: 'bg-amber/25 text-foreground border-amber',
  PENDING: 'bg-muted text-muted-foreground border-input',
  COMPLETED: 'bg-muted/60 text-muted-foreground border-dashed border-input',
};

const bayNumber = (code: string): number => Number(code.replace(/\D/g, '')) || 0;

/**
 * The lane board: every bay is a lane, every job a block placed by its time slot.
 * When the planner moves a job, its block glides to the new lane and time, and stays outlined for a few
 * seconds. This is where the replan becomes visible.
 */
export function LaneBoard({ bays, showClock = true }: { bays: Bay[]; showClock?: boolean }) {
  const ordered = useMemo(() => [...bays].sort((a, b) => bayNumber(a.code) - bayNumber(b.code)), [bays]);
  const blocks = useMemo<Block[]>(
    () => ordered.flatMap((bay, row) => bay.appointments.map((a) => ({
      id: a.id, row, startMin: minuteOfDayIST(a.slotStart), endMin: minuteOfDayIST(a.slotEnd), label: a.serviceType,
      sub: `${a.vehicle.make} ${a.vehicle.model}`, technician: a.technician?.name ?? 'No technician yet', status: a.status,
    }))),
    [ordered],
  );

  const previous = useRef<Map<string, string>>(new Map());
  const [moved, setMoved] = useState<Set<string>>(new Set());

  useEffect(() => {
    const next = new Map(blocks.map((b) => [b.id, `${b.row}:${b.startMin}`]));
    const changed = blocks.filter((b) => previous.current.has(b.id) && previous.current.get(b.id) !== next.get(b.id)).map((b) => b.id);
    previous.current = next;
    if (changed.length === 0) return;
    setMoved((current) => new Set([...current, ...changed]));
    const timer = setTimeout(() => setMoved((current) => new Set([...current].filter((id) => !changed.includes(id)))), MOVED_HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [blocks]);

  // The booked share of each bay's working day, from the jobs on the board.
  const used = (bay: Bay) => Math.round((bay.appointments.reduce((sum, a) => sum + Math.max(0, Math.min(minuteOfDayIST(a.slotEnd), DAY_END) - Math.max(minuteOfDayIST(a.slotStart), DAY_START)), 0) / SPAN) * 100);
  const pct = (minute: number) => ((Math.min(Math.max(minute, DAY_START), DAY_END) - DAY_START) / SPAN) * 100;

  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <div className="min-w-[860px]" style={{ paddingLeft: LABEL_WIDTH }}>
        <div className="relative h-8 border-b text-xs text-muted-foreground" aria-hidden>
          {HOURS.map((h) => <span key={h} className="num absolute top-2 -translate-x-1/2" style={{ left: `${pct(h)}%` }}>{formatMinuteOfDay(h).replace(':00', '')}</span>)}
        </div>

        <div className="relative" style={{ height: ordered.length * ROW_HEIGHT }}>
          {ordered.map((bay, row) => (
            <div key={bay.id} className="absolute left-0 right-0 flex items-center border-b border-dashed border-amber/50" style={{ top: row * ROW_HEIGHT, height: ROW_HEIGHT, marginLeft: -LABEL_WIDTH }}>
              <div className="w-[92px] shrink-0 px-3 text-sm">
                <span className="font-medium">{bay.code}</span>
                <span className="block truncate text-[11px] leading-none text-muted-foreground" title={`${used(bay)}% of the day booked`}>{bay.kind.toLowerCase()} · <span className="num">{used(bay)}%</span></span>
              </div>
            </div>
          ))}

          {showClock && (
            <div className="pointer-events-none absolute inset-y-0 w-px bg-signal" style={{ left: `${pct(DEMO_NOW_MIN)}%` }} aria-hidden>
              <span className="num absolute -top-px left-1 whitespace-nowrap rounded-sm bg-signal px-1 text-[10px] font-semibold text-white">{formatMinuteOfDay(DEMO_NOW_MIN)}</span>
            </div>
          )}

          {blocks.map((block) => {
            const width = Math.max(pct(block.endMin) - pct(block.startMin), 1.2);
            return (
              <motion.div
                key={block.id}
                initial={false}
                animate={{ left: `${pct(block.startMin)}%`, width: `${width}%`, top: block.row * ROW_HEIGHT + 4 }}
                transition={{ type: 'spring', stiffness: 70, damping: 16 }}
                className="absolute z-10"
                style={{ height: ROW_HEIGHT - 8 }}
              >
                <Link
                  href={`/admin/appointments/${block.id}`}
                  title={`${block.label}, ${block.sub}, technician: ${block.technician}`}
                  className={cn('block h-full overflow-hidden rounded-sm border px-1.5 py-0.5 text-[11px] leading-tight transition-shadow hover:shadow-md',
                    TONE[block.status] ?? TONE.PENDING, moved.has(block.id) && 'ring-2 ring-signal ring-offset-1')}
                >
                  <span className="block truncate font-medium">{block.label}</span>
                  <span className="block truncate opacity-80">{block.technician} · {block.sub}</span>
                </Link>
              </motion.div>
            );
          })}
        </div>
      </div>
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">
        {showClock && 'The orange line is the demo clock. '}Each job shows the technician doing it, and each bay how much of its 9 am to 6 pm day is booked. A job that moves is outlined for a few seconds. Times are India time.
      </p>
    </div>
  );
}
