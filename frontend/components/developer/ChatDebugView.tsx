'use client';

import { useQuery } from '@tanstack/react-query';
import { Check, Minus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EmptyState } from '@/components/shared/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { developerService, type PipelineItem } from '@/services/developer';
import { formatDayTime, humanize } from '@/utils/format';

/** Remembered per browser, so the panel stays as the developer left it. */
const PANEL_KEY = 'laneos.pipelinePanel';
const REFRESH_MS = 4000; // a chat in another window shows up here while it happens

const MARK = {
  done: { icon: Check, className: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  skipped: { icon: Minus, className: 'bg-muted text-muted-foreground' },
  failed: { icon: X, className: 'bg-destructive/15 text-destructive' },
} as const;

/** The stages of one turn, each marked done, skipped (not needed) or failed. */
function Pipeline({ name, items, durationMs }: { name: string; items: PipelineItem[]; durationMs?: number | null }) {
  return (
    <div className="rounded-xl border border-dashed bg-background/70 p-3">
      <p className="mb-2 font-mono text-[11px] text-muted-foreground">
        {name}{durationMs ? `, ${(durationMs / 1000).toFixed(1)} s` : ''}
      </p>
      <ol aria-label={name} className="space-y-1.5">
        {items.map((item, i) => {
          const mark = MARK[item.state];
          return (
            <li key={`${item.label}-${i}`} className="flex gap-2 text-xs">
              <span aria-label={item.state} className={cn('mt-px grid size-4 shrink-0 place-items-center rounded-full', mark.className)}>
                <mark.icon className="size-3" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="font-medium">{item.label}</span>
                <span className="block break-words text-muted-foreground">{item.detail}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function usePanelSetting(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(true);
  useEffect(() => { setOn(localStorage.getItem(PANEL_KEY) !== 'off'); }, []);
  return [on, (value) => { setOn(value); localStorage.setItem(PANEL_KEY, value ? 'on' : 'off'); }];
}

/**
 * Every customer chat with the agent pipeline of each turn under the message that started it:
 * intent, symptoms, documents found, classification, confidence, the interview decision, diagnosis,
 * recommended service, then the scheduling of the visit. Developers and admins only.
 */
export function ChatDebugView() {
  const [selected, setSelected] = useState<string | null>(null);
  const [showPipeline, setShowPipeline] = usePanelSetting();
  const chats = useQuery({ queryKey: ['dev-chats'], queryFn: developerService.chats, refetchInterval: REFRESH_MS });
  const activeId = selected ?? chats.data?.[0]?.id;
  const detail = useQuery({ queryKey: ['dev-chat', activeId], queryFn: () => developerService.chat(activeId!), enabled: !!activeId, refetchInterval: REFRESH_MS });
  const chat = detail.data;

  if (chats.data?.length === 0) return <EmptyState title="No chats yet" hint="Report a problem as a customer and the chat appears here with its pipeline." />;

  return (
    <div className="grid gap-5 lg:grid-cols-[19rem_1fr]">
      <ul className="max-h-[75vh] divide-y overflow-y-auto rounded-2xl border bg-card shadow-soft" aria-label="Chats">
        {chats.isLoading && <li className="space-y-2 p-3"><Skeleton className="h-10" /><Skeleton className="h-10" /></li>}
        {chats.isError && <li role="alert" className="p-3 text-sm text-destructive">{(chats.error as Error).message}</li>}
        {chats.data?.map((row) => (
          <li key={row.id}>
            <button type="button" onClick={() => setSelected(row.id)} aria-current={row.id === activeId}
              className={cn('w-full px-4 py-3 text-left hover:bg-accent/50', row.id === activeId && 'bg-accent')}>
              <span className="line-clamp-2 block text-sm font-medium">{row.title}</span>
              <span className="num block text-xs text-muted-foreground">
                {row.vehicle.make} {row.vehicle.model}, {formatDayTime(row.lastActivityAt)}, {row.messageCount} messages, {humanize(row.state)}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {chat ? (
        <section key={chat.id} aria-label="Chat" className="min-w-0 space-y-3 rounded-2xl border bg-card p-4">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {chat.vehicle.make} {chat.vehicle.model}, {chat.vehicle.registrationNo}. {humanize(chat.state)}{chat.category ? `, ${chat.category}` : ''}
            </p>
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
              <button type="button" role="switch" aria-checked={showPipeline} aria-label="Show pipeline" onClick={() => setShowPipeline(!showPipeline)}
                className={cn('relative h-5 w-9 rounded-full transition-colors', showPipeline ? 'bg-primary' : 'bg-muted-foreground/30')}>
                <span className={cn('absolute left-0.5 top-0.5 size-4 rounded-full bg-white shadow transition-transform', showPipeline && 'translate-x-4')} />
              </button>
              Show pipeline
            </label>
          </header>

          <ol className="space-y-3" aria-label="Conversation">
            {chat.messages.map((m, i) => {
              const mine = m.sender === 'CUSTOMER';
              return (
                <li key={i} className={cn('flex flex-col gap-2', mine ? 'items-end' : 'items-start')}>
                  <p className={cn('max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-1.5 text-sm', mine ? 'bg-primary text-primary-foreground' : m.kind === 'SAFETY' ? 'bg-destructive/10 text-destructive' : 'bg-muted')}>{m.text}</p>
                  {showPipeline && m.pipeline && (
                    <div className="w-full max-w-xl self-end"><Pipeline name={`Pipeline for "${m.text}"`} items={m.pipeline} durationMs={m.durationMs} /></div>
                  )}
                </li>
              );
            })}
          </ol>

          {showPipeline && chat.scheduling.map((run) => <Pipeline key={run.runId} name="Scheduling" items={run.items} />)}
        </section>
      ) : activeId ? <Skeleton className="h-96 rounded-2xl" /> : null}
    </div>
  );
}
