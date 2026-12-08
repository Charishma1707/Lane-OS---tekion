'use client';

import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * What is being done while a request runs, one line at a time. The lines appear on a timer, so the last one
 * is never ticked: only the arrival of the answer (which removes this) means the work is finished.
 */
export function WorkingSteps({ steps, label, intervalMs = 900 }: { steps: string[]; label: string; intervalMs?: number }) {
  const [count, setCount] = useState(1);
  useEffect(() => {
    if (count >= steps.length) return;
    const id = setTimeout(() => setCount((c) => c + 1), intervalMs);
    return () => clearTimeout(id);
  }, [count, steps.length, intervalMs]);

  return (
    <section role="status" aria-label={label} className="rise overflow-hidden rounded-2xl border bg-card shadow-soft">
      <div className="h-0.5 bg-muted"><div className="h-full bg-gradient-to-r from-deep via-teal-brand to-sky-brand transition-[width] duration-700" style={{ width: `${Math.round((count / (steps.length + 1)) * 100)}%` }} /></div>
      <ol className="space-y-3 p-4 text-sm">
        {steps.slice(0, count).map((step, i) => {
          const done = i < count - 1;
          return (
            <li key={step} data-state={done ? 'done' : 'active'} className="rise flex items-center gap-3">
              <span className={cn('grid size-5 shrink-0 place-items-center rounded-full', done ? 'bg-primary text-primary-foreground' : 'border-2 border-primary')} aria-hidden>
                {done ? <Check className="pop size-3" strokeWidth={3} /> : <span className="size-2 animate-pulse rounded-full bg-primary" />}
              </span>
              <span className={cn(done ? 'text-muted-foreground' : 'font-medium')}>{step}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
