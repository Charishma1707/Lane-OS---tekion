'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import { customerService } from '@/services/customer';
import type { ChatSummary } from '@/types';
import { formatDayTime } from '@/utils/format';

export const CHAT_PAGE = '/portal/complaint/new';
export const CHATS_KEY = ['chats'] as const;

/** Where a chat stands, in the customer's words: still talking, ready to book, or what happened to the visit. */
function statusKey(chat: ChatSummary): string {
  const visit = chat.appointment?.status;
  if (visit === 'COMPLETED') return 'chat.statusDone';
  if (visit === 'CANCELLED') return 'chat.statusCancelled';
  if (visit) return 'chat.statusBooked';
  return chat.state === 'READY' ? 'chat.statusReady' : 'chat.statusAsking';
}

/**
 * The customer's problem chats, most recently active first. Each link opens one chat by its id, so its messages,
 * photos and diagnosis are always loaded from that chat alone.
 */
export function ChatList({ activeId, className }: { activeId: string | null; className?: string }) {
  const t = useT();
  const chats = useQuery({ queryKey: CHATS_KEY, queryFn: customerService.chats });

  return (
    <nav aria-label={t('chat.yourChats')} className={cn('space-y-3', className)}>
      <Button asChild variant={activeId ? 'outline' : 'default'} size="sm" className="w-full">
        <Link href={CHAT_PAGE} aria-current={activeId ? undefined : 'page'}><Plus className="size-4" aria-hidden />{t('chat.newChat')}</Link>
      </Button>
      {chats.isPending ? (
        <div className="space-y-2" role="status">
          {[0, 1, 2].map((i) => <div key={i} className="shimmer h-14 rounded-xl" />)}
          <span className="sr-only">{t('common.loading')}</span>
        </div>
      ) : chats.isError ? (
        <div role="alert" className="space-y-2 text-sm">
          <p className="text-destructive">{t('chat.listFailed')}</p>
          <Button size="sm" variant="outline" onClick={() => chats.refetch()}>{t('common.tryAgain')}</Button>
        </div>
      ) : chats.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('chat.noChats')}</p>
      ) : (
        <ul className="max-h-[60vh] space-y-1.5 overflow-y-auto pr-1">
          {chats.data.map((chat) => {
            const active = chat.id === activeId;
            return (
              <li key={chat.id}>
                <Link
                  href={`${CHAT_PAGE}?complaint=${chat.id}`}
                  aria-current={active ? 'page' : undefined}
                  className={cn('block rounded-xl border px-3 py-2 text-sm transition-colors',
                    active ? 'border-primary bg-primary/10' : 'bg-card hover:bg-accent')}
                >
                  <span className="line-clamp-2 font-medium">{chat.title}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <span>{chat.vehicle.make} {chat.vehicle.model}</span>
                    <span>{formatDayTime(chat.lastActivityAt)}</span>
                  </span>
                  <span className="mt-1 inline-block rounded-full bg-muted px-2 py-0.5 text-xs">{t(statusKey(chat))}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}
