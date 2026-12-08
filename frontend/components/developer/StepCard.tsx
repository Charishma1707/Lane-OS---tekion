'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { RunStep } from '@/services/developer';
import { cn } from '@/lib/utils';
import { Json } from './Json';

interface ModelCall { model: string; instructions: string; input: string; answer: unknown; durationMs: number }
interface Trace { node?: string; changed?: Record<string, unknown>; modelCalls?: ModelCall[] }

/** One step of a run: what it was given, what it asked the AI, what it produced and what it changed. */
export function StepCard({ step, number }: { step: RunStep; number: number }) {
  const [open, setOpen] = useState(false);
  const { state, ...input } = step.input ?? {};
  const { summary, trace, ...output } = (step.output ?? {}) as { summary?: string; trace?: Trace } & Record<string, unknown>;
  const calls = trace?.modelCalls ?? [];
  const after = state && trace?.changed ? { ...(state as object), ...trace.changed } : null;

  return (
    <li role="group" aria-label={`${number}. ${step.step}`} id={`step-${step.id}`} className="rise overflow-hidden rounded-2xl border bg-card shadow-soft">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-accent/40">
        <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{number}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{step.agent} <span className="font-mono text-xs text-muted-foreground">{step.step}</span></span>
          {summary && <span className="block truncate text-xs text-muted-foreground">{summary}</span>}
        </span>
        {calls.length > 0 && <span className="rounded-full bg-sky-brand/25 px-2 py-0.5 text-xs font-medium">{calls.length} AI call{calls.length > 1 ? 's' : ''}</span>}
        <span className="num text-xs text-muted-foreground">{step.durationMs} ms</span>
        <ChevronDown className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="space-y-3 border-t px-4 py-4">
              {summary && <p className="text-sm">{summary}</p>}
              <Json title="Input" value={input} />
              <Json title="State it started with" value={state} />
              {calls.map((call, i) => (
                <div key={i} className="space-y-2 rounded-xl border border-sky-brand/50 p-3">
                  <p className="text-xs font-semibold">AI call {i + 1}: {call.model}, {call.durationMs} ms</p>
                  <Json title="Instructions given to the AI" value={call.instructions} />
                  <Json title="What was sent" value={call.input} />
                  {call.answer === null ? <p className="text-xs text-destructive">The AI gave no usable answer, so the backup rules were used.</p> : <Json title="What it answered" value={call.answer} />}
                </div>
              ))}
              <Json title="Output" value={output} />
              <Json title="What it changed" value={trace?.changed} />
              <Json title="State afterwards" value={after} />
              {!step.input && !trace && !Object.keys(output).length && <p className="text-xs text-muted-foreground">Only the summary was recorded. Runs made before step recording have no input or state.</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}
