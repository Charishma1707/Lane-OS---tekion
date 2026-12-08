'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { EmptyState, PageHeader } from '@/components/shared/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { developerService, type RunDetail } from '@/services/developer';
import { formatDayTime, humanize } from '@/utils/format';
import { Json } from './Json';
import { StepCard } from './StepCard';
import { WORKFLOWS, workflowLabel, workflowOf } from './workflows';

/** The disruption behind a run, and every approval it raised: who decided what, and when. */
function Disruption({ run }: { run: RunDetail }) {
  const d = run.disruption;
  if (!d) return null;
  const event = (d.payload as { event?: string; note?: string } | null);
  return (
    <section aria-label="Disruption" className="space-y-2 rounded-2xl border border-amber/50 bg-amber/5 p-4">
      <h3 className="text-sm font-semibold">Disruption: {humanize(d.type)} ({humanize(d.status)})</h3>
      {event?.event && <p className="text-sm">{event.event}</p>}
      <p className="num text-xs text-muted-foreground">Raised {formatDayTime(d.createdAt)}{d.resolvedAt ? `, resolved ${formatDayTime(d.resolvedAt)}` : ''}</p>
      {d.approvals.length > 0 && (
        <ul className="space-y-1 text-sm">
          {d.approvals.map((a) => (
            <li key={a.id}>Approval: {a.title}. <span className="font-medium">{humanize(a.status)}</span>{a.decidedBy ? ` by ${a.decidedBy.name}` : ''}{a.decidedAt ? `, ${formatDayTime(a.decidedAt)}` : ''}</li>
          ))}
        </ul>
      )}
      <Json title="Disruption record" value={d.payload} />
    </section>
  );
}

/** The whole workflow, with the steps this run went through lit up. */
function Path({ run }: { run: RunDetail }) {
  const workflow = workflowOf(run.trigger);
  if (!workflow) return null;
  const ran = new Map(run.logs.map((l) => [(l.output as { trace?: { node?: string } } | null)?.trace?.node ?? l.step, l.id]));
  return (
    <div className="space-y-2">
      <ol className="flex flex-wrap items-center gap-1.5" aria-label="Path taken">
        {workflow.steps.map((name) => {
          const id = ran.get(name);
          return (
            <li key={name}>
              <button type="button" disabled={!id} onClick={() => document.getElementById(`step-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                className={cn('rounded-full border px-2.5 py-1 font-mono text-xs', id ? 'border-primary bg-primary text-primary-foreground' : 'border-dashed text-muted-foreground')}
                aria-label={`${name}${id ? '' : ' (did not run)'}`}>{name}</button>
            </li>
          );
        })}
      </ol>
      <p className="text-xs text-muted-foreground">Filled steps ran, dashed ones did not. {workflow.note}</p>
    </div>
  );
}

/** Every recorded workflow run. Without a header when it sits under the developer page's tabs. */
export function DeveloperView({ embedded = false }: { embedded?: boolean }) {
  const [trigger, setTrigger] = useState<string | undefined>();
  const [selected, setSelected] = useState<string | null>(null);
  const runs = useQuery({ queryKey: ['dev-runs', trigger], queryFn: () => developerService.runs(trigger), refetchInterval: 4000 });
  const activeId = selected ?? runs.data?.[0]?.id;
  const detail = useQuery({ queryKey: ['dev-run', activeId], queryFn: () => developerService.run(activeId!), enabled: !!activeId });
  const run = detail.data;

  return (
    <>
      {!embedded && <PageHeader title="Developer view" description="Every workflow run: what went in, each step's state, what the AI was asked and answered, and what came out. New runs appear by themselves." />}
      <div className="mb-4 flex flex-wrap gap-2">
        {[{ trigger: undefined, label: 'All' }, ...WORKFLOWS].map((w) => (
          <button key={w.label} type="button" aria-pressed={trigger === w.trigger} onClick={() => { setTrigger(w.trigger); setSelected(null); }}
            className={cn('rounded-full border px-3 py-1.5 text-sm', trigger === w.trigger ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-accent')}>{w.label}</button>
        ))}
      </div>
      {runs.isError && <p role="alert" className="text-sm text-destructive">{(runs.error as Error).message}</p>}
      {runs.data?.length === 0 && <EmptyState title="No runs of this kind yet" hint="Use the app (report a problem, book, report a late part) and the run will appear here." />}
      <div className="grid gap-5 lg:grid-cols-[19rem_1fr]">
        <ul className="max-h-[75vh] divide-y overflow-y-auto rounded-2xl border bg-card shadow-soft" aria-label="Runs">
          {runs.isLoading && <li className="space-y-2 p-3"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></li>}
          {runs.data?.map((row) => (
            <li key={row.id}>
              <button type="button" onClick={() => setSelected(row.id)} aria-current={row.id === activeId} className={cn('w-full px-4 py-3 text-left hover:bg-accent/50', row.id === activeId && 'bg-accent')}>
                <span className="block text-sm font-medium">{workflowLabel(row.trigger)}</span>
                <span className="num block text-xs text-muted-foreground">{formatDayTime(row.startedAt)}, {row._count.logs} {row._count.logs === 1 ? 'step' : 'steps'}, {((row.durationMs ?? 0) / 1000).toFixed(1)} s, {humanize(row.status)}</span>
              </button>
            </li>
          ))}
        </ul>
        {run ? (
          <div key={run.id} className="min-w-0 space-y-4">
            <Path run={run} />
            <Disruption run={run} />
            {(run.complaint || run.appointment) && (
              <section aria-label="What happened" className="space-y-3 rounded-2xl border bg-card p-4">
                {run.complaint && (
                  <>
                    <h3 className="text-sm font-semibold">The customer&apos;s chat, as it stands now</h3>
                    <ol className="space-y-1.5 text-sm">
                      {run.complaint.messages.map((m, i) => (
                        <li key={i} className={cn('flex', m.sender === 'CUSTOMER' ? 'justify-end' : 'justify-start')}>
                          <span className={cn('max-w-[85%] rounded-2xl px-3 py-1.5', m.sender === 'CUSTOMER' ? 'bg-primary text-primary-foreground' : 'bg-muted')}>{m.text}</span>
                        </li>
                      ))}
                    </ol>
                    <Json title="Diagnosis now" value={run.complaint.diagnosis} />
                  </>
                )}
                <Json title="Visit" value={run.appointment} />
              </section>
            )}
            <ol className="space-y-2.5" aria-label="Steps">
              {run.logs.map((step, i) => <StepCard key={step.id} step={step} number={i + 1} />)}
            </ol>
          </div>
        ) : activeId ? <Skeleton className="h-96 rounded-2xl" /> : null}
      </div>
    </>
  );
}
