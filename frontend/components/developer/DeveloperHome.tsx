'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Badge } from '@/components/ui/badge';
import { dealerService } from '@/services/dealer';
import { cn } from '@/lib/utils';
import { ChatDebugView } from './ChatDebugView';
import { DeveloperView } from './DeveloperView';

const TABS = [
  { id: 'chats', label: 'Conversations', description: 'Each customer chat with the agent pipeline of every turn: intent, symptoms, documents, classification, confidence, the interview decision, diagnosis, service and scheduling.' },
  { id: 'runs', label: 'Workflow runs', description: "Every workflow run: what went in, each step's state, what the AI was asked and answered, and what came out." },
] as const;

/** The developer page: chats with their pipeline first, then the raw workflow runs. Updates by itself. */
export function DeveloperHome() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('chats');
  const active = TABS.find((t) => t.id === tab)!;
  const status = useQuery({ queryKey: ['ai-status'], queryFn: dealerService.aiStatus, staleTime: 30_000, retry: false });
  return (
    <>
      <PageHeader title="Developer view" description={active.description}
        actions={status.data
          ? <p className="flex flex-wrap items-center gap-2 text-sm"><Badge variant="outline">Model: {status.data.aiProvider}</Badge><Badge variant="outline">Voice: {status.data.speechToText ? 'on' : 'off'}</Badge><Badge variant="outline">OCR: {status.data.ocrEngine}</Badge></p>
          : status.isError ? <Badge variant="outline" className="border-destructive text-destructive">AI service offline</Badge> : null} />
      <div role="tablist" aria-label="Developer view" className="mb-4 flex gap-1 border-b">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={cn('-mb-px border-b-2 px-3 py-2 text-sm font-medium', tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={active.label}>
        {tab === 'chats' ? <ChatDebugView /> : <DeveloperView embedded />}
      </div>
    </>
  );
}
